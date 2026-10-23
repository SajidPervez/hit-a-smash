import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "./testHelpers";
import { recordMatchResult } from "./matchService";
import {
  notifyTournamentStarted,
  trustedAppOrigin,
} from "./matchNotifications";

const ORIGIN = "https://rally.example.com";
const fetchMock = vi.fn();

type Sent = { to: string; subject: string; text: string; html: string };

type ResendBody = { to: string[]; subject: string; text: string; html: string };

/** Every email sent so far, whether as a single request or inside a batch. */
function sent(): Sent[] {
  return fetchMock.mock.calls.flatMap(([, init]) => {
    const body = JSON.parse(String((init as RequestInit).body)) as
      | ResendBody
      | ResendBody[];
    return (Array.isArray(body) ? body : [body]).map((email) => ({
      to: email.to[0],
      subject: email.subject,
      text: email.text,
      html: email.html,
    }));
  });
}

const waitForEmails = (count: number) =>
  vi.waitFor(() => expect(sent()).toHaveLength(count));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () => new Response(JSON.stringify({ id: "e" }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("MAIL_FROM", "Hit a smash <test@example.com>");
  vi.stubEnv("APP_URL", ORIGIN);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function setup(skills = [5, 3, 4, 2]) {
  const club = await prisma.club.create({
    data: { name: "Rally Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (const [i, skillLevel] of skills.entries()) {
    const user = await prisma.user.create({
      data: {
        email: `member${i}-${Math.random()}@example.com`,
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
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    format: "SINGLES",
    requestedByUserId: memberships[0].userId,
    memberIds: memberships.map((m) => m.id),
  });
  return { club, memberships, tournament };
}

describe("team names in emails", () => {
  it("names a team's players after its name when it has one", async () => {
    const { tournament } = await setup();
    await waitForEmails(4);
    fetchMock.mockClear();
    const match = tournament.matches[0];
    await prisma.entrant.update({
      where: { id: match.entrantBId! },
      data: { name: "Net Ninjas" },
    });

    await notifyTournamentStarted({ tournamentId: tournament.id, origin: ORIGIN });

    // The player on the other side of that match sees the opposing team named.
    const sentEmails = sent();
    expect(sentEmails.filter((e) => e.text.includes("vs Net Ninjas ("))).toHaveLength(1);
    // Everyone else's emails are unchanged (no team name anywhere).
    expect(sentEmails.filter((e) => e.text.includes("Net Ninjas"))).toHaveLength(1);
  });
});

describe("draw email", () => {
  it("emails every enrolled player their own match with links when the draw is made", async () => {
    const { club, memberships, tournament } = await setup();

    await waitForEmails(4);

    const emails = sent();
    expect(emails.map((e) => e.to).sort()).toEqual(
      memberships.map((m) => m.user.email).sort(),
    );
    const matchLinks = tournament.matches.map(
      (m) =>
        `${ORIGIN}/clubs/${club.id}/tournaments/${tournament.id}/matches/${m.id}/live`,
    );
    for (const email of emails) {
      // Exactly one of the two round-1 matches is theirs.
      expect(matchLinks.filter((link) => email.text.includes(link))).toHaveLength(
        1,
      );
      expect(email.text).toContain(
        `${ORIGIN}/clubs/${club.id}/tournaments/${tournament.id}/bracket`,
      );
      expect(email.text).toContain(`${ORIGIN}/matches?clubId=${club.id}`);
      expect(email.subject).toBe(`${tournament.title}: the draw is set`);
    }
  });

  it("includes the start date when the tournament has one", async () => {
    const { tournament } = await setup();
    await waitForEmails(4);
    fetchMock.mockClear();
    await prisma.tournament.update({
      where: { id: tournament.id },
      data: { startsAt: new Date("2026-11-14T00:00:00.000Z") },
    });

    await notifyTournamentStarted({ tournamentId: tournament.id, origin: ORIGIN });

    expect(sent()).toHaveLength(4);
    for (const email of sent()) {
      expect(email.subject).toContain("Saturday, November 14, 2026");
      expect(email.text).toContain("Starts: Saturday, November 14, 2026");
    }
  });

  it("tells an unpaired odd player they have no matches", async () => {
    const { memberships, tournament } = await setup([5, 3, 4, 2]);
    await waitForEmails(4);
    fetchMock.mockClear();
    const outsider = await prisma.user.create({
      data: { email: "late@example.com", name: "Late", passwordHash: "hash" },
    });
    const lateMembership = await prisma.membership.create({
      data: {
        userId: outsider.id,
        clubId: memberships[0].clubId,
        status: "ACTIVE",
        skillLevel: 3,
      },
    });
    await prisma.enrollment.create({
      data: { tournamentId: tournament.id, membershipId: lateMembership.id },
    });

    await notifyTournamentStarted({ tournamentId: tournament.id, origin: ORIGIN });

    const late = sent().find((e) => e.to === "late@example.com")!;
    expect(late.text).toContain("not in this draw");
    expect(late.text).not.toContain("Your matches:");
  });
});

describe("result email", () => {
  it("emails only the two players in the match when a result is recorded", async () => {
    const { memberships, tournament } = await setup();
    await waitForEmails(4);
    fetchMock.mockClear();

    const match = tournament.matches[0];
    const entrantA = tournament.entrants.find((e) => e.id === match.entrantAId)!;
    const entrantB = tournament.entrants.find((e) => e.id === match.entrantBId)!;
    const playerA = memberships.find(
      (m) => m.id === entrantA.members[0].membershipId,
    )!;
    const playerB = memberships.find(
      (m) => m.id === entrantB.members[0].membershipId,
    )!;

    await recordMatchResult({
      matchId: match.id,
      userId: playerA.userId,
      scoreA: 21,
      scoreB: 15,
    });

    await waitForEmails(2);
    const emails = sent();
    expect(emails.map((e) => e.to).sort()).toEqual(
      [playerA.user.email, playerB.user.email].sort(),
    );
    const winner = emails.find((e) => e.to === playerA.user.email)!;
    const loser = emails.find((e) => e.to === playerB.user.email)!;
    expect(winner.text).toContain("You won!");
    expect(winner.text).toContain("Score (you first): 21–15");
    expect(loser.text).toContain("You lost.");
    expect(loser.text).toContain("Score (you first): 15–21");
    for (const email of emails) {
      expect(email.text).toContain(
        `${ORIGIN}/clubs/${tournament.clubId}/tournaments/${tournament.id}/matches/${match.id}/live`,
      );
    }
  });

  it("emails the players in the next round once the previous round is complete", async () => {
    const { memberships, tournament } = await setup();
    await waitForEmails(4);
    fetchMock.mockClear();

    const winners: string[] = [];
    for (const match of tournament.matches) {
      const entrantA = tournament.entrants.find((e) => e.id === match.entrantAId)!;
      const playerA = memberships.find(
        (m) => m.id === entrantA.members[0].membershipId,
      )!;
      winners.push(playerA.user.email);
      await recordMatchResult({
        matchId: match.id,
        userId: playerA.userId,
        scoreA: 21,
        scoreB: 10,
      });
    }

    // 4 result emails (two per match) + 2 final-draw emails.
    await waitForEmails(6);
    const drawEmails = sent().filter((e) => e.subject.endsWith("your Final match"));
    expect(drawEmails.map((e) => e.to).sort()).toEqual([...winners].sort());
  });

  it("sends nothing when email delivery is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const { memberships, tournament } = await setup();

    await recordMatchResult({
      matchId: tournament.matches[0].id,
      userId: memberships[0].userId,
      scoreA: 21,
      scoreB: 15,
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("trustedAppOrigin", () => {
  it("uses the configured origin", async () => {
    expect(await trustedAppOrigin()).toBe(ORIGIN);
  });

  it("adds a scheme and drops a trailing slash", async () => {
    vi.stubEnv("APP_URL", "rally.example.com/");
    expect(await trustedAppOrigin()).toBe("https://rally.example.com");
  });

  it("returns null in production when no origin is configured, rather than trusting request headers", async () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(await trustedAppOrigin()).toBeNull();
  });
});
