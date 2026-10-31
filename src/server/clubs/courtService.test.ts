import { describe, it, expect } from "vitest";
import { TournamentFormat } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import {
  addCourt,
  removeCourt,
  listCourts,
  assignMatchCourt,
  ForbiddenError,
  CourtLabelTakenError,
  CourtNotFoundError,
  MatchAlreadyDecidedError,
  PlayerDoubleBookedError,
} from "./courtService";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

/**
 * Club with an admin, two extra members, and a finalized 4-entrant
 * singles tournament (2 round-1 matches + a final).
 */
async function createClubWithActiveTournament() {
  const club = await prisma.club.create({
    data: {
      name: "Court Club",
      inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    },
  });
  const admin = await signUp({
    email: `admin-${Math.random()}@example.com`,
    password: "password123",
    name: "Admin",
  });
  const adminMembership = await prisma.membership.create({
    data: {
      userId: admin.id,
      clubId: club.id,
      role: "ADMIN",
      status: "ACTIVE",
      skillLevel: 3,
      selfSkillLevel: 3,
    },
  });

  const memberIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const member = await signUp({
      email: `member-${i}-${Math.random()}@example.com`,
      password: "password123",
      name: `Member ${i}`,
    });
    const membership = await prisma.membership.create({
      data: {
        userId: member.id,
        clubId: club.id,
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });
    memberIds.push(membership.id);
  }

  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: admin.id,
    format: TournamentFormat.SINGLES,
    memberIds: [adminMembership.id, ...memberIds],
  });

  return { club, admin, adminMembership, tournament };
}

describe("addCourt", () => {
  it("auto-numbers the default label after existing courts", async () => {
    const { club, admin } = await createClubWithActiveTournament();

    const first = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    expect(first.label).toBe("Court 1");

    const second = await addCourt({
      clubId: club.id,
      requestedByUserId: admin.id,
      label: "  Center Court  ",
    });
    expect(second.label).toBe("Center Court");

    const third = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    expect(third.label).toBe("Court 3");
  });

  it("rejects a duplicate label within the club", async () => {
    const { club, admin } = await createClubWithActiveTournament();
    await addCourt({ clubId: club.id, requestedByUserId: admin.id, label: "Court 1" });
    await expect(
      addCourt({ clubId: club.id, requestedByUserId: admin.id, label: "Court 1" }),
    ).rejects.toThrow(CourtLabelTakenError);
    // A different label in the same club is fine.
    const other = await addCourt({ clubId: club.id, requestedByUserId: admin.id, label: "Court 2" });
    expect(other.label).toBe("Court 2");
  });

  it("rejects a non-admin", async () => {
    const { club } = await createClubWithActiveTournament();
    const member = await signUp({
      email: `noadmin-${Math.random()}@example.com`,
      password: "password123",
      name: "Member",
    });
    await prisma.membership.create({
      data: {
        userId: member.id,
        clubId: club.id,
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });
    await expect(
      addCourt({ clubId: club.id, requestedByUserId: member.id }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("removeCourt", () => {
  it("clears match assignments pointing at the removed court", async () => {
    const { club, admin, tournament } = await createClubWithActiveTournament();
    const court = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    const match = tournament.matches[0];
    await assignMatchCourt({
      matchId: match.id,
      requestedByUserId: admin.id,
      courtId: court.id,
    });

    await removeCourt({ clubId: club.id, requestedByUserId: admin.id, courtId: court.id });

    const matchAfter = await prisma.match.findUniqueOrThrow({ where: { id: match.id } });
    expect(matchAfter.courtId).toBeNull();
    expect(await prisma.court.findUnique({ where: { id: court.id } })).toBeNull();
  });
});

describe("assignMatchCourt", () => {
  it("assigns and clears a court on an undecided match", async () => {
    const { club, admin, tournament } = await createClubWithActiveTournament();
    const court = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    const match = tournament.matches[0];

    const assigned = await assignMatchCourt({
      matchId: match.id,
      requestedByUserId: admin.id,
      courtId: court.id,
    });
    expect(assigned.courtId).toBe(court.id);

    const cleared = await assignMatchCourt({
      matchId: match.id,
      requestedByUserId: admin.id,
      courtId: null,
    });
    expect(cleared.courtId).toBeNull();
  });

  it("lets several undecided matches share a court so the schedule can be planned ahead", async () => {
    const { club, admin, tournament } = await createClubWithActiveTournament();
    const court = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    const [matchA, matchB] = tournament.matches;

    const first = await assignMatchCourt({
      matchId: matchA.id,
      requestedByUserId: admin.id,
      courtId: court.id,
    });
    const second = await assignMatchCourt({
      matchId: matchB.id,
      requestedByUserId: admin.id,
      courtId: court.id,
    });

    expect(first.courtId).toBe(court.id);
    expect(second.courtId).toBe(court.id);
  });

  it("rejects assigning a court to a decided match", async () => {
    const { club, admin, tournament } = await createClubWithActiveTournament();
    const court = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    const match = tournament.matches[0];
    await prisma.match.update({
      where: { id: match.id },
      data: { winnerId: match.entrantAId },
    });

    await expect(
      assignMatchCourt({
        matchId: match.id,
        requestedByUserId: admin.id,
        courtId: court.id,
      }),
    ).rejects.toThrow(MatchAlreadyDecidedError);
  });

  it("rejects a court from another club", async () => {
    const { admin, tournament } = await createClubWithActiveTournament();
    const otherClub = await prisma.club.create({
      data: {
        name: "Other Club",
        inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
      },
    });
    const otherClubCourt = await prisma.court.create({
      data: { clubId: otherClub.id, label: "Other Court" },
    });

    await expect(
      assignMatchCourt({
        matchId: tournament.matches[0].id,
        requestedByUserId: admin.id,
        courtId: otherClubCourt.id,
      }),
    ).rejects.toThrow(CourtNotFoundError);
  });

  it("rejects a non-admin requester", async () => {
    const { club, tournament } = await createClubWithActiveTournament();
    const member = await prisma.membership.findFirstOrThrow({
      where: { clubId: club.id, role: "MEMBER" },
    });
    await expect(
      assignMatchCourt({
        matchId: tournament.matches[0].id,
        requestedByUserId: member.userId,
        courtId: null,
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("assignMatchCourt: one player, one match at a time", () => {
  /**
   * Two round-1 matches sharing a player (a real tournament only does this
   * across rounds, which is the same situation once a round advances).
   */
  async function setupSharedPlayer() {
    const ctx = await createClubWithActiveTournament();
    const courtA = await addCourt({ clubId: ctx.club.id, requestedByUserId: ctx.admin.id });
    const courtB = await addCourt({ clubId: ctx.club.id, requestedByUserId: ctx.admin.id });
    const [first, second] = ctx.tournament.matches;
    await prisma.match.update({
      where: { id: second.id },
      data: { entrantAId: first.entrantAId },
    });
    return { ...ctx, courtA, courtB, first, second };
  }

  it("refuses to put a player on court now in two matches, and says who and where", async () => {
    const { admin, courtA, courtB, first, second } = await setupSharedPlayer();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: admin.id, courtId: courtA.id });

    const attempt = assignMatchCourt({
      matchId: second.id,
      requestedByUserId: admin.id,
      courtId: courtB.id,
    });
    await expect(attempt).rejects.toBeInstanceOf(PlayerDoubleBookedError);
    await expect(attempt).rejects.toThrow(/is already booked on Court 1 at the same time/);
    await expect(attempt).rejects.toThrow(/can't go on Court 2\./);
  });

  it("leaves the match unassigned when it refuses", async () => {
    const { admin, courtA, courtB, first, second } = await setupSharedPlayer();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: admin.id, courtId: courtA.id });
    await assignMatchCourt({
      matchId: second.id,
      requestedByUserId: admin.id,
      courtId: courtB.id,
    }).catch(() => undefined);

    const stored = await prisma.match.findUniqueOrThrow({ where: { id: second.id } });
    expect(stored.courtId).toBeNull();
  });

  it("allows the same player's next match to queue behind their current one", async () => {
    const { admin, courtA, first, second } = await setupSharedPlayer();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: admin.id, courtId: courtA.id });
    const queued = await assignMatchCourt({
      matchId: second.id,
      requestedByUserId: admin.id,
      courtId: courtA.id,
    });
    expect(queued.courtId).toBe(courtA.id);
  });

  it("allows it once the other match is off court, or the clashing one is cleared", async () => {
    const { admin, courtA, courtB, first, second } = await setupSharedPlayer();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: admin.id, courtId: courtA.id });
    await assignMatchCourt({ matchId: first.id, requestedByUserId: admin.id, courtId: null });
    const assigned = await assignMatchCourt({
      matchId: second.id,
      requestedByUserId: admin.id,
      courtId: courtB.id,
    });
    expect(assigned.courtId).toBe(courtB.id);
  });

  it("never blocks taking a court away", async () => {
    const { admin, courtA, courtB, first, second } = await setupSharedPlayer();
    // A clash that already exists (say, a queue that advanced into it).
    await prisma.match.update({ where: { id: first.id }, data: { courtId: courtA.id } });
    await prisma.match.update({ where: { id: second.id }, data: { courtId: courtB.id } });

    const cleared = await assignMatchCourt({
      matchId: second.id,
      requestedByUserId: admin.id,
      courtId: null,
    });
    expect(cleared.courtId).toBeNull();
  });
});

describe("listCourts", () => {
  it("lists the club's courts in creation order", async () => {
    const { club, admin } = await createClubWithActiveTournament();
    await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    await addCourt({ clubId: club.id, requestedByUserId: admin.id });

    expect((await listCourts(club.id)).map((c) => c.label)).toEqual([
      "Court 1",
      "Court 2",
    ]);
  });
});
