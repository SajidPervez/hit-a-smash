import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { parseDraftDraw } from "@/lib/draftDraw";
import {
  createTournament,
  finalizeTournament,
  publishDraftDraw,
  unpublishDraftDraw,
  updateTournamentSettings,
  setOddPlayerStrategy,
  ForbiddenError,
  NotEnrollingError,
} from "./tournamentService";
import { enrollMember, unenrollMember } from "./enrollmentService";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () => new Response(JSON.stringify({ id: "e" }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function setup(count = 4) {
  const club = await prisma.club.create({
    data: { name: "Rally Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (let i = 0; i < count; i++) {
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
        skillLevel: 3,
      },
    });
    memberships.push({ ...membership, user });
  }
  const admin = memberships[0];
  const tournament = await createTournament({
    clubId: club.id,
    requestedByUserId: admin.userId,
    format: "DOUBLES",
  });
  for (const m of memberships) {
    await enrollMember({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      targetMembershipId: m.id,
    });
  }
  return { club, memberships, admin, tournament };
}

const reload = (id: string) =>
  prisma.tournament.findUniqueOrThrow({ where: { id } });

describe("publishDraftDraw", () => {
  it("stores the groups as membership ids only and stamps the publish time", async () => {
    const { memberships, admin, tournament } = await setup();
    const groups = [
      [memberships[0].id, memberships[1].id],
      [memberships[2].id, memberships[3].id],
    ];

    await publishDraftDraw({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      groups,
    });

    const saved = await reload(tournament.id);
    expect(saved.draftDrawPublishedAt).not.toBeNull();
    const draft = parseDraftDraw(saved.draftDraw)!;
    expect(draft.groups.map((g) => [...g].sort())).toEqual(
      groups.map((g) => [...g].sort()),
    );
    expect(draft.reserveMembershipId).toBeNull();
    // Nothing but ids: no names, emails or skill numbers.
    expect(saved.draftDraw).not.toMatch(/Member \d|@example|skill/i);
  });

  it("rejects non-admins", async () => {
    const { memberships, tournament } = await setup();
    await expect(
      publishDraftDraw({
        tournamentId: tournament.id,
        requestedByUserId: memberships[1].userId,
        groups: [
          [memberships[0].id, memberships[1].id],
          [memberships[2].id, memberships[3].id],
        ],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect((await reload(tournament.id)).draftDraw).toBeNull();
  });

  it("rejects a grouping that isn't a clean split of the roster", async () => {
    const { memberships, admin, tournament } = await setup();
    await expect(
      publishDraftDraw({
        tournamentId: tournament.id,
        requestedByUserId: admin.userId,
        groups: [[memberships[0].id, memberships[1].id]],
      }),
    ).rejects.toThrow();
    expect((await reload(tournament.id)).draftDraw).toBeNull();
  });

  it("can't be published once the tournament is finalized", async () => {
    const { memberships, admin, tournament } = await setup();
    await finalizeTournament({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
    });
    await expect(
      publishDraftDraw({
        tournamentId: tournament.id,
        requestedByUserId: admin.userId,
        groups: [
          [memberships[0].id, memberships[1].id],
          [memberships[2].id, memberships[3].id],
        ],
      }),
    ).rejects.toBeInstanceOf(NotEnrollingError);
  });
});

describe("withdrawing a draft draw", () => {
  async function published() {
    const ctx = await setup();
    await publishDraftDraw({
      tournamentId: ctx.tournament.id,
      requestedByUserId: ctx.admin.userId,
      groups: [
        [ctx.memberships[0].id, ctx.memberships[1].id],
        [ctx.memberships[2].id, ctx.memberships[3].id],
      ],
    });
    expect((await reload(ctx.tournament.id)).draftDraw).not.toBeNull();
    return ctx;
  }

  it("is done by an admin withdrawing it", async () => {
    const { admin, tournament } = await published();
    await unpublishDraftDraw({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
    });
    const saved = await reload(tournament.id);
    expect(saved.draftDraw).toBeNull();
    expect(saved.draftDrawPublishedAt).toBeNull();
  });

  it("lets only admins withdraw it", async () => {
    const { memberships, tournament } = await published();
    await expect(
      unpublishDraftDraw({
        tournamentId: tournament.id,
        requestedByUserId: memberships[1].userId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect((await reload(tournament.id)).draftDraw).not.toBeNull();
  });

  it("happens automatically when someone leaves", async () => {
    const { memberships, admin, tournament } = await published();
    await unenrollMember({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      targetMembershipId: memberships[3].id,
    });
    const saved = await reload(tournament.id);
    expect(saved.draftDraw).toBeNull();
    // Kept, so the admin can be told the draft was withdrawn automatically.
    expect(saved.draftDrawPublishedAt).not.toBeNull();
  });

  it("happens automatically when someone enrolls", async () => {
    const { club, admin, tournament } = await published();
    const user = await prisma.user.create({
      data: { email: "late@example.com", name: "Late", passwordHash: "hash" },
    });
    const late = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        status: "ACTIVE",
        skillLevel: 3,
      },
    });
    await enrollMember({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      targetMembershipId: late.id,
    });
    expect((await reload(tournament.id)).draftDraw).toBeNull();
  });

  it("happens automatically when the settings change", async () => {
    const { admin, tournament } = await published();
    await updateTournamentSettings({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      format: "DOUBLES",
      title: "Renamed",
    });
    expect((await reload(tournament.id)).draftDraw).toBeNull();
  });

  it("happens automatically when the odd-player choice changes", async () => {
    const { admin, tournament } = await published();
    await setOddPlayerStrategy({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      strategy: "RESERVE",
    });
    const saved = await reload(tournament.id);
    expect(saved.draftDraw).toBeNull();
    expect(saved.draftDrawPublishedAt).not.toBeNull();
  });

  it("happens when the tournament is finalized", async () => {
    const { admin, tournament } = await published();
    await finalizeTournament({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
    });
    const saved = await reload(tournament.id);
    expect(saved.draftDraw).toBeNull();
    expect(saved.draftDrawPublishedAt).toBeNull();
  });
});

describe("draft draw email", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("MAIL_FROM", "Hit a smash <test@example.com>");
    vi.stubEnv("APP_URL", "https://rally.example.com");
  });

  type Body = { to: string[]; subject: string; text: string };
  // Every email sent so far, whether as a single request or inside a batch.
  const bodies = () =>
    fetchMock.mock.calls.flatMap(([, init]) => {
      const body = JSON.parse(String((init as RequestInit).body)) as
        | Body
        | Body[];
      return Array.isArray(body) ? body : [body];
    });

  it("emails enrolled players only the first time a draft is published", async () => {
    const { memberships, admin, tournament } = await setup();
    const groups = [
      [memberships[0].id, memberships[1].id],
      [memberships[2].id, memberships[3].id],
    ];
    // Creating and enrolling happened before delivery was configured above;
    // nothing was sent for it.
    fetchMock.mockClear();

    await publishDraftDraw({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      groups,
    });
    await vi.waitFor(() => expect(bodies()).toHaveLength(4));

    const emails = bodies();
    expect(emails.map((e) => e.to[0]).sort()).toEqual(
      memberships.map((m) => m.user.email).sort(),
    );
    const first = emails.find((e) => e.to[0] === memberships[0].user.email)!;
    expect(first.subject).toBe(`${tournament.title}: draft draw is up`);
    expect(first.text).toContain("you're paired with Member 1");
    expect(first.text).toContain(
      `https://rally.example.com/clubs/${tournament.clubId}/tournaments/${tournament.id}`,
    );
    expect((await reload(tournament.id)).draftDrawNotifiedAt).not.toBeNull();

    // Republishing (even after withdrawing) doesn't email again.
    fetchMock.mockClear();
    await unpublishDraftDraw({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
    });
    await publishDraftDraw({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      groups,
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("doesn't mark members as notified when email isn't configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const { memberships, admin, tournament } = await setup();
    await publishDraftDraw({
      tournamentId: tournament.id,
      requestedByUserId: admin.userId,
      groups: [
        [memberships[0].id, memberships[1].id],
        [memberships[2].id, memberships[3].id],
      ],
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await reload(tournament.id)).draftDrawNotifiedAt).toBeNull();
  });
});
