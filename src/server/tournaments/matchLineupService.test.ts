import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createTournament,
  finalizeTournament,
  setOddPlayerStrategy,
} from "./tournamentService";
import { enrollMember } from "./enrollmentService";
import {
  InvalidLineupError,
  NoReserveError,
  revertSubstitution,
  setTrioLineup,
  substituteReserve,
} from "./matchLineupService";
import { AlreadyDecidedError, ForbiddenError } from "./matchService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";

async function setup(playerCount: number, strategy: "TRIO" | "RESERVE") {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (let i = 0; i < playerCount; i++) {
    const user = await prisma.user.create({
      data: { email: `m${i}-${Math.random()}@example.com`, name: `M${i}`, passwordHash: "h" },
    });
    memberships.push(
      await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel: 1 + (i % 5),
          selfSkillLevel: 1 + (i % 5),
        },
      }),
    );
  }
  const adminId = memberships[0].userId;
  const t = await createTournament({
    clubId: club.id,
    requestedByUserId: adminId,
    format: "DOUBLES",
  });
  for (const m of memberships) {
    await enrollMember({ tournamentId: t.id, requestedByUserId: adminId, targetMembershipId: m.id });
  }
  await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy });
  const done = await finalizeTournament({ tournamentId: t.id, requestedByUserId: adminId });
  return { done, memberships, adminId };
}

describe("setTrioLineup", () => {
  it("lets an admin choose which two trio members play", async () => {
    const { done, adminId, memberships } = await setup(7, "TRIO");
    const trio = done.entrants.find((e) => e.members.length === 3)!;
    const match = done.matches.find(
      (m) => m.entrantAId === trio.id || m.entrantBId === trio.id,
    )!;
    const chosen = trio.members.slice(1).map((m) => m.membershipId);

    await setTrioLineup({
      matchId: match.id,
      requestedByUserId: adminId,
      entrantId: trio.id,
      membershipIds: chosen,
    });

    const rows = await prisma.matchLineup.findMany({
      where: { matchId: match.id, entrantId: trio.id },
    });
    expect(rows.map((r) => r.membershipId).sort()).toEqual([...chosen].sort());

    await expect(
      setTrioLineup({
        matchId: match.id,
        requestedByUserId: memberships[1].userId,
        entrantId: trio.id,
        membershipIds: chosen,
      }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      setTrioLineup({
        matchId: match.id,
        requestedByUserId: adminId,
        entrantId: trio.id,
        membershipIds: [chosen[0], chosen[0]],
      }),
    ).rejects.toThrow(InvalidLineupError);
    await expect(
      setTrioLineup({
        matchId: match.id,
        requestedByUserId: adminId,
        entrantId: trio.id,
        membershipIds: [chosen[0], "someone-else"],
      }),
    ).rejects.toThrow(InvalidLineupError);
  });

  it("is refused once the match has a result, and for non-trio teams", async () => {
    const { done, adminId } = await setup(7, "TRIO");
    const pair = done.entrants.find((e) => e.members.length === 2)!;
    const pairMatch = done.matches.find(
      (m) => m.entrantAId === pair.id || m.entrantBId === pair.id,
    )!;
    await expect(
      setTrioLineup({
        matchId: pairMatch.id,
        requestedByUserId: adminId,
        entrantId: pair.id,
        membershipIds: pair.members.map((m) => m.membershipId),
      }),
    ).rejects.toThrow(InvalidLineupError);

    await prisma.match.update({
      where: { id: pairMatch.id },
      data: { winnerId: pair.id, scoreA: 21, scoreB: 10 },
    });
    await expect(
      setTrioLineup({
        matchId: pairMatch.id,
        requestedByUserId: adminId,
        entrantId: pair.id,
        membershipIds: pair.members.map((m) => m.membershipId),
      }),
    ).rejects.toThrow(AlreadyDecidedError);
  });
});

describe("leaderboard with a rotating trio", () => {
  it("credits only the fielded players, not the benched trio member", async () => {
    const { done, memberships } = await setup(7, "TRIO");
    const trio = done.entrants.find((e) => e.members.length === 3)!;
    const match = done.matches.find(
      (m) => m.entrantBId !== null && (m.entrantAId === trio.id || m.entrantBId === trio.id),
    )!;
    await prisma.match.update({
      where: { id: match.id },
      data: { winnerId: trio.id, scoreA: 21, scoreB: 10 },
    });

    const fielded = (
      await prisma.matchLineup.findMany({ where: { matchId: match.id, entrantId: trio.id } })
    ).map((l) => l.membershipId);
    const benched = trio.members.find((m) => !fielded.includes(m.membershipId))!;

    const board = await getClubLeaderboard(memberships[0].clubId);
    const winsOf = (id: string) => board.find((r) => r.membershipId === id)!.wins;
    expect(winsOf(benched.membershipId)).toBe(0);
    for (const id of fielded) expect(winsOf(id)).toBe(1);
  });
});

describe("reserve substitution", () => {
  async function reserveSetup() {
    const base = await setup(7, "RESERVE");
    const real = base.done.matches.find((m) => m.entrantBId !== null)!;
    const entrant = base.done.entrants.find((e) => e.id === real.entrantAId)!;
    return { ...base, match: real, entrant };
  }

  it("records the substitution against the match and reverts cleanly", async () => {
    const { done, adminId, match, entrant } = await reserveSetup();
    const out = entrant.members[0].membershipId;
    const stays = entrant.members[1].membershipId;

    await substituteReserve({
      matchId: match.id,
      requestedByUserId: adminId,
      entrantId: entrant.id,
      outMembershipId: out,
    });

    const sub = await prisma.matchSubstitution.findFirstOrThrow({ where: { matchId: match.id } });
    expect(sub).toMatchObject({
      entrantId: entrant.id,
      outMembershipId: out,
      inMembershipId: done.reserveMembershipId,
      adminUserId: adminId,
    });
    const rows = await prisma.matchLineup.findMany({
      where: { matchId: match.id, entrantId: entrant.id },
    });
    expect(rows.map((r) => r.membershipId).sort()).toEqual(
      [stays, done.reserveMembershipId!].sort(),
    );
    // The team's regular members are unchanged.
    expect(
      (await prisma.entrantMember.findMany({ where: { entrantId: entrant.id } })).map(
        (m) => m.membershipId,
      ),
    ).toContain(out);

    await revertSubstitution({
      matchId: match.id,
      requestedByUserId: adminId,
      entrantId: entrant.id,
    });
    expect(await prisma.matchSubstitution.count({ where: { matchId: match.id } })).toBe(0);
    expect(await prisma.matchLineup.count({ where: { matchId: match.id } })).toBe(0);
  });

  it("rejects bad substitutions", async () => {
    const { adminId, match, entrant, memberships } = await reserveSetup();
    await expect(
      substituteReserve({
        matchId: match.id,
        requestedByUserId: adminId,
        entrantId: entrant.id,
        outMembershipId: "not-on-this-team",
      }),
    ).rejects.toThrow(InvalidLineupError);
    await expect(
      substituteReserve({
        matchId: match.id,
        requestedByUserId: memberships[1].userId,
        entrantId: entrant.id,
        outMembershipId: entrant.members[0].membershipId,
      }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      revertSubstitution({ matchId: match.id, requestedByUserId: adminId, entrantId: entrant.id }),
    ).rejects.toThrow(InvalidLineupError);
  });

  it("needs a reserve to exist", async () => {
    const { done, adminId } = await setup(7, "TRIO");
    const match = done.matches.find((m) => m.entrantBId !== null)!;
    const entrant = done.entrants.find((e) => e.id === match.entrantAId)!;
    await expect(
      substituteReserve({
        matchId: match.id,
        requestedByUserId: adminId,
        entrantId: entrant.id,
        outMembershipId: entrant.members[0].membershipId,
      }),
    ).rejects.toThrow(NoReserveError);
  });
});
