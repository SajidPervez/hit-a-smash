import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createTournament,
  finalizeTournament,
  previewPairing,
  reshufflePairing,
  setOddPlayerStrategy,
  OddPlayerStrategyRequiredError,
  WaitingForEvenPlayersError,
} from "./tournamentService";
import { enrollMember, unenrollMember } from "./enrollmentService";
import { InvalidGroupingError } from "./pairingEngine";
import { getGroupStandings } from "./groupMatchService";

async function createClub(skills: number[]) {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (const [i, skillLevel] of skills.entries()) {
    const user = await prisma.user.create({
      data: {
        email: `m${i}-${Math.random()}@example.com`,
        name: `Member ${i}`,
        passwordHash: "hash",
      },
    });
    memberships.push(
      await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel,
          selfSkillLevel: skillLevel,
        },
      }),
    );
  }
  return { club, memberships, adminId: memberships[0].userId };
}

async function openTournament(
  clubId: string,
  adminId: string,
  memberIds: string[],
  extra: { structure?: "GROUP_KNOCKOUT"; knockoutCutoff?: number } = {},
) {
  const tournament = await createTournament({
    clubId,
    requestedByUserId: adminId,
    format: "DOUBLES",
    ...extra,
  });
  for (const id of memberIds) {
    await enrollMember({
      tournamentId: tournament.id,
      requestedByUserId: adminId,
      targetMembershipId: id,
    });
  }
  return tournament;
}

const teamOf = (groups: { members: { membershipId: string }[] }[]) =>
  groups.map((g) => g.members.map((m) => m.membershipId).sort());

describe("balanced doubles pairing", () => {
  it("pairs an even roster with every player in exactly one team and no odd warning", async () => {
    const { club, memberships, adminId } = await createClub([5, 4, 4, 3, 3, 2, 2, 1]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));

    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });

    expect(preview.reserve).toBeNull();
    expect(preview.groups.flatMap((g) => g.members.map((m) => m.membershipId)).sort()).toEqual(
      memberships.map((m) => m.id).sort(),
    );
    expect(preview.groups.every((g) => g.members.length === 2)).toBe(true);
    expect(["Good", "OK", "Poor"]).toContain(preview.balance.label);
  });

  it("gives the same preview on repeat (deterministic default seed)", async () => {
    const { club, memberships, adminId } = await createClub([5, 4, 4, 3, 3, 2, 2, 1]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));
    const a = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const b = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    expect(teamOf(b.groups)).toEqual(teamOf(a.groups));
  });

  it("avoids repeating last tournament's partners when balance allows", async () => {
    const { club, memberships, adminId } = await createClub([3, 3, 3, 3, 3, 3, 3, 3]);
    const ids = memberships.map((m) => m.id);
    const first = await openTournament(club.id, adminId, ids);
    const firstPairs = (
      await previewPairing({ tournamentId: first.id, requestedByUserId: adminId })
    ).groups;
    await finalizeTournament({
      tournamentId: first.id,
      requestedByUserId: adminId,
      groups: teamOf(firstPairs),
    });

    const second = await openTournament(club.id, adminId, ids);
    const secondPairs = teamOf(
      (await previewPairing({ tournamentId: second.id, requestedByUserId: adminId })).groups,
    );
    const before = new Set(teamOf(firstPairs).map((t) => t.join("|")));
    expect(secondPairs.filter((t) => before.has(t.join("|")))).toHaveLength(0);
  });
});

describe("odd player count", () => {
  async function oddSetup() {
    const base = await createClub([5, 4, 4, 3, 3, 2, 1]);
    const t = await openTournament(base.club.id, base.adminId, base.memberships.map((m) => m.id));
    return { ...base, t };
  }

  it("blocks pairing until the admin chooses a strategy", async () => {
    const { t, adminId } = await oddSetup();
    await expect(
      previewPairing({ tournamentId: t.id, requestedByUserId: adminId }),
    ).rejects.toThrow(OddPlayerStrategyRequiredError);
    await expect(
      finalizeTournament({ tournamentId: t.id, requestedByUserId: adminId }),
    ).rejects.toThrow(OddPlayerStrategyRequiredError);
  });

  it("Reserve: one player sits out and is recorded only on confirmation", async () => {
    const { t, adminId, memberships } = await oddSetup();
    await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy: "RESERVE" });

    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    expect(preview.reserve).not.toBeNull();
    const paired = preview.groups.flatMap((g) => g.members.map((m) => m.membershipId));
    expect(paired).toHaveLength(6);
    expect(paired).not.toContain(preview.reserve!.membershipId);
    expect((await prisma.tournament.findUnique({ where: { id: t.id } }))!.reserveMembershipId).toBeNull();

    const done = await finalizeTournament({
      tournamentId: t.id,
      requestedByUserId: adminId,
      groups: teamOf(preview.groups),
    });
    expect(done.reserveMembershipId).toBe(preview.reserve!.membershipId);
    expect(done.entrants).toHaveLength(3);
    expect(memberships.map((m) => m.id)).toContain(done.reserveMembershipId);
  });

  it("Reserve: the role rotates to whoever has sat out the fewest times", async () => {
    const { club, memberships, adminId } = await createClub([3, 3, 3, 3, 3]);
    const ids = memberships.map((m) => m.id);
    const reserves: string[] = [];
    for (let round = 0; round < 5; round++) {
      const t = await openTournament(club.id, adminId, ids);
      await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy: "RESERVE" });
      const done = await finalizeTournament({ tournamentId: t.id, requestedByUserId: adminId });
      reserves.push(done.reserveMembershipId!);
    }
    expect(new Set(reserves).size).toBe(5);
  });

  it("Wait: pairing stays blocked until the count is even", async () => {
    const { t, adminId, memberships } = await oddSetup();
    await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy: "WAIT" });
    await expect(
      previewPairing({ tournamentId: t.id, requestedByUserId: adminId }),
    ).rejects.toThrow(WaitingForEvenPlayersError);

    // Enrolling another member changes the roster: the choice resets and the
    // now-even roster pairs with no warning.
    const club = memberships[0].clubId;
    const user = await prisma.user.create({
      data: { email: `late-${Math.random()}@example.com`, name: "Late", passwordHash: "h" },
    });
    const late = await prisma.membership.create({
      data: { userId: user.id, clubId: club, status: "ACTIVE", skillLevel: 3, selfSkillLevel: 3 },
    });
    await enrollMember({ tournamentId: t.id, requestedByUserId: adminId, targetMembershipId: late.id });
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    expect(preview.reserve).toBeNull();
    expect(preview.groups).toHaveLength(4);
  });

  it("clears the choice whenever the roster changes, so an odd count warns again", async () => {
    const { t, adminId, memberships } = await oddSetup();
    await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy: "RESERVE" });
    await unenrollMember({ tournamentId: t.id, requestedByUserId: adminId, targetMembershipId: memberships[6].id });
    await unenrollMember({ tournamentId: t.id, requestedByUserId: adminId, targetMembershipId: memberships[5].id });
    await unenrollMember({ tournamentId: t.id, requestedByUserId: adminId, targetMembershipId: memberships[4].id });
    // 4 enrolled (even), strategy cleared.
    expect((await prisma.tournament.findUnique({ where: { id: t.id } }))!.oddPlayerStrategy).toBeNull();
    await enrollMember({ tournamentId: t.id, requestedByUserId: adminId, targetMembershipId: memberships[4].id });
    await expect(
      previewPairing({ tournamentId: t.id, requestedByUserId: adminId }),
    ).rejects.toThrow(OddPlayerStrategyRequiredError);
  });

  it("rejects a finalize that leaves out more than one player", async () => {
    const { t, adminId } = await oddSetup();
    await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy: "RESERVE" });
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const groups = teamOf(preview.groups).slice(0, 2);
    await expect(
      finalizeTournament({ tournamentId: t.id, requestedByUserId: adminId, groups }),
    ).rejects.toThrow(InvalidGroupingError);
  });
});

describe("rotating trio", () => {
  async function trioTournament(playerCount = 15) {
    const skills = Array.from({ length: playerCount }, (_, i) => 1 + (i % 5));
    const base = await createClub(skills);
    const t = await openTournament(
      base.club.id,
      base.adminId,
      base.memberships.map((m) => m.id),
      { structure: "GROUP_KNOCKOUT", knockoutCutoff: 2 },
    );
    await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: base.adminId, strategy: "TRIO" });
    return { ...base, t };
  }

  it("previews exactly one team of three with no reserve", async () => {
    const { t, adminId } = await trioTournament();
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    expect(preview.reserve).toBeNull();
    expect(preview.groups.map((g) => g.members.length).sort()).toEqual([2, 2, 2, 2, 2, 2, 3]);
  });

  it("makes the trio one entrant, fields two per match, and each member sits out twice in six matches", async () => {
    const { t, adminId } = await trioTournament();
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const done = await finalizeTournament({
      tournamentId: t.id,
      requestedByUserId: adminId,
      groups: teamOf(preview.groups),
    });

    expect(done.entrants).toHaveLength(7);
    expect(done.reserveMembershipId).toBeNull();
    const trio = done.entrants.find((e) => e.members.length === 3)!;
    const trioMatches = done.matches.filter(
      (m) => m.entrantAId === trio.id || m.entrantBId === trio.id,
    );
    expect(trioMatches).toHaveLength(6);

    const rows = await prisma.matchLineup.findMany({ where: { entrantId: trio.id } });
    for (const match of trioMatches) {
      expect(rows.filter((r) => r.matchId === match.id)).toHaveLength(2);
    }
    for (const member of trio.members) {
      const played = rows.filter((r) => r.membershipId === member.membershipId).length;
      expect(trioMatches.length - played).toBe(2);
    }
    // Only the trio's matches have lineup rows.
    expect(await prisma.matchLineup.count()).toBe(12);
  });

  it("counts the trio once in the standings", async () => {
    const { t, adminId } = await trioTournament();
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    await finalizeTournament({
      tournamentId: t.id,
      requestedByUserId: adminId,
      groups: teamOf(preview.groups),
    });
    const { standings } = await getGroupStandings(t.id);
    expect(standings).toHaveLength(7);
  });

  it("rejects a confirmation that doesn't have exactly one team of three", async () => {
    const { t, adminId } = await trioTournament(7);
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const groups = teamOf(preview.groups);
    const flat = groups.flat();
    const evenSplit = [flat.slice(0, 2), flat.slice(2, 4), flat.slice(4, 6), flat.slice(6)];
    await expect(
      finalizeTournament({ tournamentId: t.id, requestedByUserId: adminId, groups: evenSplit }),
    ).rejects.toThrow(InvalidGroupingError);
  });

  it("does not give lineups to teams of three in a TEAM tournament", async () => {
    const base = await createClub([5, 4, 4, 3, 3, 2]);
    const t = await createTournament({
      clubId: base.club.id,
      requestedByUserId: base.adminId,
      format: "TEAM",
      teamSize: 3,
    });
    for (const m of base.memberships) {
      await enrollMember({ tournamentId: t.id, requestedByUserId: base.adminId, targetMembershipId: m.id });
    }
    await finalizeTournament({ tournamentId: t.id, requestedByUserId: base.adminId });
    expect(await prisma.matchLineup.count()).toBe(0);
  });
});

describe("reshuffle", () => {
  it("returns a different pairing within tolerance, writes a log row and no history", async () => {
    const { club, memberships, adminId } = await createClub([5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 1, 1, 4]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });

    const next = await reshufflePairing({
      tournamentId: t.id,
      requestedByUserId: adminId,
      groups: teamOf(preview.groups),
      seed: preview.seed,
      refill: preview.refill,
      shownKeys: preview.shownKeys,
    });

    expect(next.message).toBeUndefined();
    expect(teamOf(next.groups)).not.toEqual(teamOf(preview.groups));
    expect(await prisma.pairingReshuffleLog.count({ where: { tournamentId: t.id } })).toBe(1);
    const log = await prisma.pairingReshuffleLog.findFirstOrThrow({ where: { tournamentId: t.id } });
    expect(log.adminUserId).toBe(adminId);
    expect(log.costAfter).toBeLessThanOrEqual(log.costBefore + Math.max(0.05, 0.1 * log.costBefore) + 1e-9);
    expect(await prisma.entrant.count({ where: { tournamentId: t.id } })).toBe(0);
    expect(await prisma.membership.count({ where: { clubId: club.id, skillOverride: { not: null } } })).toBe(0);
  });

  it("logs seeds above 2^31 as a signed 32-bit value so the Postgres insert fits", async () => {
    const { club, memberships, adminId } = await createClub([5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 1, 1, 4]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const bigSeed = 2_810_952_732; // from a production failure; > 2_147_483_647

    await reshufflePairing({
      tournamentId: t.id,
      requestedByUserId: adminId,
      groups: teamOf(preview.groups),
      seed: bigSeed,
      refill: 0,
      shownKeys: preview.shownKeys,
    });

    const log = await prisma.pairingReshuffleLog.findFirstOrThrow({ where: { tournamentId: t.id } });
    // SQLite wouldn't reject an out-of-range integer, so check the bounds here.
    expect(log.seed).toBeGreaterThanOrEqual(-2_147_483_648);
    expect(log.seed).toBeLessThanOrEqual(2_147_483_647);
    // The original seed is recoverable (attempt 0 uses it as-is).
    expect(log.seed >>> 0).toBe(bigSeed);
  });

  it("keeps locked pairs together across reshuffles", async () => {
    const { club, memberships, adminId } = await createClub([5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 1]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const locked = teamOf(preview.groups)[0];

    let current = preview;
    for (let i = 0; i < 3; i++) {
      current = await reshufflePairing({
        tournamentId: t.id,
        requestedByUserId: adminId,
        groups: teamOf(current.groups),
        lockedPairs: [locked],
        seed: current.seed,
        refill: current.refill,
        shownKeys: current.shownKeys,
      });
      expect(teamOf(current.groups)).toContainEqual(locked);
    }
  });

  it("keeps the same reserve while reshuffling an odd roster", async () => {
    const { club, memberships, adminId } = await createClub([5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 4]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));
    await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy: "RESERVE" });
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const next = await reshufflePairing({
      tournamentId: t.id,
      requestedByUserId: adminId,
      groups: teamOf(preview.groups),
      seed: preview.seed,
      refill: preview.refill,
      shownKeys: preview.shownKeys,
    });
    expect(next.reserve?.membershipId).toBe(preview.reserve!.membershipId);
  });

  it("says so when every pair is locked", async () => {
    const { club, memberships, adminId } = await createClub([3, 3, 3, 3]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });
    const groups = teamOf(preview.groups);
    const next = await reshufflePairing({
      tournamentId: t.id,
      requestedByUserId: adminId,
      groups,
      lockedPairs: groups,
      seed: preview.seed,
      refill: preview.refill,
      shownKeys: preview.shownKeys,
    });
    expect(next.message).toBe(
      "No other equally balanced pairing available. Tick “Allow less balanced” to see looser options.",
    );
  });

  it("allow-less-balanced finds alternatives that the normal pool doesn't contain", async () => {
    // Fine-grained skills give a small normal pool, so the flag must widen
    // the search itself, not just the filter over an already-narrow pool.
    const { club, memberships, adminId } = await createClub([5, 4.2, 3.8, 3.5, 3, 2.6, 2, 1.4]);
    const t = await openTournament(club.id, adminId, memberships.map((m) => m.id));
    const preview = await previewPairing({ tournamentId: t.id, requestedByUserId: adminId });

    const run = async (allowLessBalanced: boolean) => {
      let current = preview;
      let reshuffles = 0;
      for (let i = 0; i < 40; i++) {
        const next = await reshufflePairing({
          tournamentId: t.id,
          requestedByUserId: adminId,
          groups: teamOf(current.groups),
          seed: current.seed,
          refill: current.refill,
          shownKeys: current.shownKeys,
          allowLessBalanced,
        });
        if (next.message) {
          return { reshuffles, message: next.message };
        }
        current = next;
        reshuffles++;
      }
      return { reshuffles, message: null };
    };

    const normal = await run(false);
    const loose = await run(true);

    expect(normal.message).toMatch(/Tick “Allow less balanced”/);
    expect(loose.reshuffles).toBeGreaterThan(normal.reshuffles);
    if (loose.message) expect(loose.message).toMatch(/even allowing a less balanced one/);
  });
});
