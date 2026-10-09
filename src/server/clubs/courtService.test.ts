import { describe, it, expect } from "vitest";
import { TournamentFormat } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import {
  addCourt,
  removeCourt,
  listCourts,
  assignMatchCourt,
  listHeldCourtIds,
  ForbiddenError,
  CourtLabelTakenError,
  CourtNotFoundError,
  CourtInUseError,
  MatchAlreadyDecidedError,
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

  it("refuses to put one court on two undecided matches", async () => {
    const { club, admin, tournament } = await createClubWithActiveTournament();
    const court = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    const [matchA, matchB] = tournament.matches;

    await assignMatchCourt({
      matchId: matchA.id,
      requestedByUserId: admin.id,
      courtId: court.id,
    });
    await expect(
      assignMatchCourt({
        matchId: matchB.id,
        requestedByUserId: admin.id,
        courtId: court.id,
      }),
    ).rejects.toThrow(CourtInUseError);
  });

  it("frees the court once a match is decided", async () => {
    const { club, admin, tournament } = await createClubWithActiveTournament();
    const court = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    const [matchA, matchB] = tournament.matches;

    await assignMatchCourt({
      matchId: matchA.id,
      requestedByUserId: admin.id,
      courtId: court.id,
    });
    await prisma.match.update({
      where: { id: matchA.id },
      data: { winnerId: matchA.entrantAId },
    });

    // No longer undecided — the same court is free for the next match.
    const assigned = await assignMatchCourt({
      matchId: matchB.id,
      requestedByUserId: admin.id,
      courtId: court.id,
    });
    expect(assigned.courtId).toBe(court.id);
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

describe("listHeldCourtIds / listCourts", () => {
  it("reports only courts held by undecided matches", async () => {
    const { club, admin, tournament } = await createClubWithActiveTournament();
    expect(await listHeldCourtIds(club.id)).toEqual(new Set());

    const courtA = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    const courtB = await addCourt({ clubId: club.id, requestedByUserId: admin.id });
    expect(await listCourts(club.id)).toHaveLength(2);

    await assignMatchCourt({
      matchId: tournament.matches[0].id,
      requestedByUserId: admin.id,
      courtId: courtA.id,
    });
    await prisma.match.update({
      where: { id: tournament.matches[1].id },
      data: { courtId: courtB.id, winnerId: tournament.matches[1].entrantAId },
    });

    // courtA is on an undecided match; courtB is on a decided one.
    expect(await listHeldCourtIds(club.id)).toEqual(new Set([courtA.id]));
  });
});
