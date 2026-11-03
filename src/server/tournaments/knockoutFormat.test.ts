import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "./testHelpers";
import {
  createTournament,
  setKnockoutBestOf3,
  updateTournamentSettings,
  ForbiddenError,
  InvalidMatchFormatError,
  KnockoutFormatLockedError,
} from "./tournamentService";
import { recordGameResult } from "./groupMatchService";

async function createClub(skillLevels: number[]) {
  const club = await prisma.club.create({
    data: { name: "Knockout Format Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (const [i, skillLevel] of skillLevels.entries()) {
    const user = await prisma.user.create({
      data: {
        email: `ko${i}-${Math.random()}@example.com`,
        name: `Member ${i}`,
        passwordHash: "hash",
      },
    });
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel,
      },
    });
    memberships.push({ ...membership, user });
  }
  return { club, memberships };
}

/** Four singles players, top 2 into the final: 6 group matches, then 1 final. */
async function setupFinal(options: { bestOf3: boolean; knockoutBestOf3?: boolean }) {
  const { club, memberships } = await createClub([5, 4, 3, 2]);
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: memberships[0].userId,
    format: "SINGLES",
    memberIds: memberships.map((m) => m.id),
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: 2,
    ...options,
  });
  const admin = memberships[0];
  const rank = new Map(tournament.entrants.map((e, i) => [e.id, i]));

  // Score every group match with one game, or two when the group is best of 3.
  for (const match of tournament.matches) {
    const aWins = rank.get(match.entrantAId)! < rank.get(match.entrantBId!)!;
    const [scoreA, scoreB] = aWins ? [21, 10] : [10, 21];
    const games = options.bestOf3 ? 2 : 1;
    for (let g = 0; g < games; g++) {
      await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA, scoreB });
    }
  }
  const final = await prisma.match.findFirstOrThrow({
    where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
  });
  return { club, memberships, admin, tournament, final };
}

describe("knockout format separate from the group stage", () => {
  it("makes the final best of 3 when only the knockout is best of 3", async () => {
    const { admin, tournament, final } = await setupFinal({
      bestOf3: false,
      knockoutBestOf3: true,
    });

    const first = await recordGameResult({
      matchId: final.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });
    expect(first.match.winnerId).toBeNull(); // 1-0 is not enough in a best of 3
    expect(
      (await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).status,
    ).toBe("ACTIVE");

    const second = await recordGameResult({
      matchId: final.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });
    expect(second.match.winnerId).toBe(final.entrantAId);
    expect(
      (await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).status,
    ).toBe("COMPLETED");
  }, 120000);

  it("decides the final after one game when only the group stage is best of 3", async () => {
    const { admin, final } = await setupFinal({ bestOf3: true, knockoutBestOf3: false });

    const result = await recordGameResult({
      matchId: final.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });
    expect(result.match.winnerId).toBe(final.entrantAId);
  }, 120000);

  it("makes the knockout follow bestOf3 when no knockout setting was given", async () => {
    const { club, memberships } = await createClub([5, 4, 3, 2]);
    const tournament = await createTournament({
      clubId: club.id,
      requestedByUserId: memberships[0].userId,
      format: "SINGLES",
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 2,
      bestOf3: true,
    });
    expect(tournament.knockoutBestOf3).toBeNull();
  });
});

describe("knockoutBestOf3 settings", () => {
  it("stores the knockout setting on create and on edit while enrolling", async () => {
    const { club, memberships } = await createClub([5, 4, 3, 2]);
    const admin = memberships[0];
    const created = await createTournament({
      clubId: club.id,
      requestedByUserId: admin.userId,
      format: "DOUBLES",
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 2,
      bestOf3: false,
      knockoutBestOf3: true,
    });
    expect(created.knockoutBestOf3).toBe(true);

    const edited = await updateTournamentSettings({
      tournamentId: created.id,
      requestedByUserId: admin.userId,
      format: "DOUBLES",
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 2,
      bestOf3: false,
      knockoutBestOf3: false,
    });
    expect(edited.knockoutBestOf3).toBe(false);
  });

  it("refuses the knockout setting on a single-elimination tournament", async () => {
    const { club, memberships } = await createClub([5, 4, 3, 2]);
    await expect(
      createTournament({
        clubId: club.id,
        requestedByUserId: memberships[0].userId,
        format: "SINGLES",
        knockoutBestOf3: true,
      }),
    ).rejects.toThrow(InvalidMatchFormatError);
  });

  it("works for singles, doubles and team formats", async () => {
    const { club, memberships } = await createClub([5, 4, 3, 2, 5, 4, 3, 2]);
    for (const [format, teamSize] of [
      ["SINGLES", undefined],
      ["DOUBLES", undefined],
      ["TEAM", 2],
    ] as const) {
      const tournament = await createTournament({
        clubId: club.id,
        requestedByUserId: memberships[0].userId,
        format,
        teamSize,
        structure: "GROUP_KNOCKOUT",
        knockoutCutoff: 2,
        knockoutBestOf3: true,
      });
      expect(tournament.knockoutBestOf3).toBe(true);
    }
  });
});

describe("setKnockoutBestOf3 (mid-event)", () => {
  it("lets a club admin switch a running tournament's knockout format", async () => {
    const { admin, tournament } = await setupFinal({ bestOf3: false });

    const updated = await setKnockoutBestOf3({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      knockoutBestOf3: true,
    });
    expect(updated.knockoutBestOf3).toBe(true);
    expect(updated.bestOf3).toBe(false); // the group stage is untouched
  }, 120000);

  it("applies to a final that already exists", async () => {
    const { admin, tournament, final } = await setupFinal({ bestOf3: false });
    await setKnockoutBestOf3({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      knockoutBestOf3: true,
    });

    const first = await recordGameResult({
      matchId: final.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });
    expect(first.match.winnerId).toBeNull();
  }, 120000);

  it("refuses anyone who is not a club admin", async () => {
    const { memberships, tournament } = await setupFinal({ bestOf3: false });
    await expect(
      setKnockoutBestOf3({
        tournamentId: tournament.id,
        requestedByUserId: memberships[1].userId,
        knockoutBestOf3: true,
      }),
    ).rejects.toThrow(ForbiddenError);
  }, 120000);

  it("is locked once a knockout game has been scored", async () => {
    const { admin, tournament, final } = await setupFinal({
      bestOf3: false,
      knockoutBestOf3: true,
    });
    await recordGameResult({
      matchId: final.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });

    await expect(
      setKnockoutBestOf3({
        tournamentId: tournament.id,
        requestedByUserId: admin.userId,
        knockoutBestOf3: false,
      }),
    ).rejects.toThrow(KnockoutFormatLockedError);
  }, 120000);

  it("refuses a single-elimination tournament", async () => {
    const { club, memberships } = await createClub([5, 4, 3, 2]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      requestedByUserId: memberships[0].userId,
      format: "SINGLES",
      memberIds: memberships.map((m) => m.id),
    });
    await expect(
      setKnockoutBestOf3({
        tournamentId: tournament.id,
        requestedByUserId: memberships[0].userId,
        knockoutBestOf3: true,
      }),
    ).rejects.toThrow(InvalidMatchFormatError);
  });
});
