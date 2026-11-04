import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "./testHelpers";
import { recordGameResult } from "./groupMatchService";
import { getHomeStandings } from "./homeStandings";

async function setup(structure: "GROUP_KNOCKOUT" | "SINGLE_ELIMINATION") {
  const club = await prisma.club.create({
    data: { name: "Home Standings Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (const [i, skillLevel] of [5, 4, 3, 2].entries()) {
    const user = await prisma.user.create({
      data: {
        email: `hs${i}-${Math.random()}@example.com`,
        name: `Player ${i}`,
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
        },
      }),
    );
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: memberships[0].userId,
    format: "SINGLES",
    memberIds: memberships.map((m) => m.id),
    ...(structure === "GROUP_KNOCKOUT"
      ? { structure, knockoutCutoff: 2, bestOf3: false }
      : {}),
  });
  return { memberships, tournament };
}

describe("getHomeStandings", () => {
  it("is null until a group match has been decided", async () => {
    const { tournament } = await setup("GROUP_KNOCKOUT");
    expect(await getHomeStandings(tournament)).toBeNull();
  });

  it("returns every entrant ranked, named and badged once a group match is decided", async () => {
    const { memberships, tournament } = await setup("GROUP_KNOCKOUT");
    const match = tournament.matches[0];
    await recordGameResult({
      matchId: match.id,
      userId: memberships[0].userId,
      scoreA: 21,
      scoreB: 15,
    });

    const home = await getHomeStandings(tournament);

    expect(home).not.toBeNull();
    expect(home!.knockoutCutoff).toBe(2);
    expect(home!.rows).toHaveLength(4);
    const first = home!.rows[0];
    expect(first.rank).toBe(1);
    expect(first.entrantId).toBe(match.entrantAId);
    expect(first.wins).toBe(1);
    expect(first.pointsWon).toBe(21);
    expect(first.name).toMatch(/^Player \d \(\d\.0\)$/);
    expect(first.badge?.number).toBeGreaterThan(0);
  });

  it("is null for a single-elimination tournament", async () => {
    const { tournament } = await setup("SINGLE_ELIMINATION");
    expect(await getHomeStandings(tournament)).toBeNull();
  });

  it("is null once the tournament is no longer running", async () => {
    const { memberships, tournament } = await setup("GROUP_KNOCKOUT");
    await recordGameResult({
      matchId: tournament.matches[0].id,
      userId: memberships[0].userId,
      scoreA: 21,
      scoreB: 15,
    });
    expect(await getHomeStandings({ ...tournament, status: "COMPLETED" })).toBeNull();
  });
});
