import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { createAndFinalizeTournament } from "./testHelpers";
import {
  ForbiddenError,
  InvalidTournamentTitleError,
  TournamentNotFoundError,
  normalizeTournamentTitle,
  renameTournament,
} from "./tournamentService";

describe("normalizeTournamentTitle", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeTournamentTitle("  October   2026\nOpen ")).toBe("October 2026 Open");
  });

  it("rejects an empty name", () => {
    expect(() => normalizeTournamentTitle("   ")).toThrow(InvalidTournamentTitleError);
  });

  it("rejects names over 100 characters but allows exactly 100", () => {
    expect(() => normalizeTournamentTitle("x".repeat(101))).toThrow(InvalidTournamentTitleError);
    expect(normalizeTournamentTitle("x".repeat(100))).toHaveLength(100);
  });

  it("rejects control and invisible formatting characters", () => {
    // Right-to-left override, built from its code point so the source holds no
    // invisible characters.
    const rightToLeftOverride = String.fromCodePoint(0x202e);
    expect(() => normalizeTournamentTitle(`a${rightToLeftOverride}b`)).toThrow(InvalidTournamentTitleError);
    expect(() => normalizeTournamentTitle("a\u0007b")).toThrow(InvalidTournamentTitleError);
  });

  it("allows punctuation and emoji", () => {
    expect(normalizeTournamentTitle("Wed Smashers #7 🏸")).toBe("Wed Smashers #7 🏸");
  });
});

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Rename Club", inviteCode: `CODE${Math.random()}` },
  });
  const users = [];
  const memberships = [];
  for (let i = 0; i < 4; i++) {
    const user = await signUp({
      email: `r${i}-${Math.random()}@example.com`,
      password: "password123",
      name: `Player ${i}`,
    });
    users.push(user);
    memberships.push(
      await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel: 3,
          selfSkillLevel: 3,
        },
      }),
    );
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: users[0].id,
    format: "SINGLES",
    memberIds: memberships.map((m) => m.id),
  });
  return { users, tournament };
}

describe("renameTournament", () => {
  it("lets a club admin rename a live tournament (the case the settings form can't handle)", async () => {
    const { users, tournament } = await setup();
    expect(tournament.status).toBe("ACTIVE");

    const updated = await renameTournament({
      tournamentId: tournament.id,
      requestedByUserId: users[0].id,
      title: "  Wednesday   Finals ",
    });

    expect(updated.title).toBe("Wednesday Finals");
    expect(
      (await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).title,
    ).toBe("Wednesday Finals");
  });

  it("works at every stage, including finished and cancelled", async () => {
    const { users, tournament } = await setup();
    for (const status of ["PAUSED", "COMPLETED", "CANCELLED"] as const) {
      await prisma.tournament.update({ where: { id: tournament.id }, data: { status } });
      const updated = await renameTournament({
        tournamentId: tournament.id,
        requestedByUserId: users[0].id,
        title: `Renamed while ${status}`,
      });
      expect(updated.title).toBe(`Renamed while ${status}`);
    }
  });

  it("refuses a regular member", async () => {
    const { users, tournament } = await setup();
    await expect(
      renameTournament({ tournamentId: tournament.id, requestedByUserId: users[1].id, title: "Nope" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(
      (await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).title,
    ).not.toBe("Nope");
  });

  it("refuses someone outside the club", async () => {
    const { tournament } = await setup();
    const outsider = await signUp({
      email: `o-${Math.random()}@example.com`,
      password: "password123",
      name: "Outsider",
    });
    await expect(
      renameTournament({ tournamentId: tournament.id, requestedByUserId: outsider.id, title: "Nope" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects an empty name and keeps the old one", async () => {
    const { users, tournament } = await setup();
    const before = (await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).title;
    await expect(
      renameTournament({ tournamentId: tournament.id, requestedByUserId: users[0].id, title: "  " }),
    ).rejects.toBeInstanceOf(InvalidTournamentTitleError);
    expect(
      (await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).title,
    ).toBe(before);
  });

  it("404s an unknown tournament", async () => {
    const { users } = await setup();
    await expect(
      renameTournament({ tournamentId: "nope", requestedByUserId: users[0].id, title: "X" }),
    ).rejects.toBeInstanceOf(TournamentNotFoundError);
  });
});
