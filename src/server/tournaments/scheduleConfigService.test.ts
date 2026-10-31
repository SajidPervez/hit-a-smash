import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import {
  InvalidScheduleError,
  setScheduleConfig,
  validateScheduleConfig,
} from "./scheduleConfigService";
import { ForbiddenError, TournamentArchivedError } from "./tournamentService";

const SAT = { date: "2026-11-07", startTime: "09:00", endTime: "13:00" };
const SUN = { date: "2026-11-08", startTime: "09:00", endTime: "12:00" };
const valid = {
  timeZone: "Europe/London",
  matchMinutes: 20,
  sessions: [SAT, SUN],
};

const invalid = (input: Parameters<typeof validateScheduleConfig>[0]) => {
  try {
    validateScheduleConfig(input);
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidScheduleError);
    return (error as Error).message;
  }
  throw new Error("expected the schedule to be rejected");
};

describe("validateScheduleConfig", () => {
  it("accepts sessions on different days, back to back, or none at all (clearing)", () => {
    expect(() => validateScheduleConfig(valid)).not.toThrow();
    expect(() =>
      validateScheduleConfig({
        ...valid,
        sessions: [
          { date: "2026-11-07", startTime: "09:00", endTime: "11:00" },
          { date: "2026-11-07", startTime: "11:00", endTime: "13:00" },
        ],
      }),
    ).not.toThrow();
    expect(() =>
      validateScheduleConfig({ timeZone: null, matchMinutes: null, sessions: [] }),
    ).not.toThrow();
  });

  it("needs sessions and minutes together", () => {
    expect(invalid({ ...valid, sessions: [] })).toMatch(/at least one session/i);
    expect(invalid({ ...valid, matchMinutes: null })).toMatch(/minutes per match/i);
  });

  it("limits the minutes per match", () => {
    for (const matchMinutes of [4, 181, 20.5]) {
      expect(invalid({ ...valid, matchMinutes })).toMatch(/whole number from 5 to 180/);
    }
  });

  it("rejects an unknown timezone", () => {
    expect(invalid({ ...valid, timeZone: "Mars/Olympus" })).toMatch(/timezone/i);
    expect(invalid({ ...valid, timeZone: null })).toMatch(/timezone/i);
  });

  it("rejects bad dates and times", () => {
    expect(invalid({ ...valid, sessions: [{ ...SAT, date: "2026-02-30" }] })).toMatch(
      /valid date/,
    );
    expect(invalid({ ...valid, sessions: [{ ...SAT, startTime: "9:00" }] })).toMatch(
      /times must look like/,
    );
    expect(invalid({ ...valid, sessions: [{ ...SAT, endTime: "25:00" }] })).toMatch(
      /times must look like/,
    );
  });

  it("rejects a session that ends before it starts or can't hold one match", () => {
    expect(
      invalid({ ...valid, sessions: [{ ...SAT, startTime: "13:00", endTime: "09:00" }] }),
    ).toMatch(/must end after it starts/);
    expect(
      invalid({ ...valid, sessions: [{ ...SAT, startTime: "09:00", endTime: "09:15" }] }),
    ).toMatch(/shorter than one 20-minute match/);
  });

  it("accepts any non-empty set of weekdays, or none given", () => {
    expect(() => validateScheduleConfig({ ...valid, repeatWeekdays: [3] })).not.toThrow();
    expect(() => validateScheduleConfig({ ...valid, repeatWeekdays: [0, 6] })).not.toThrow();
    expect(() => validateScheduleConfig({ ...valid, repeatWeekdays: null })).not.toThrow();
  });

  it("rejects an empty or out-of-range weekday list", () => {
    expect(invalid({ ...valid, repeatWeekdays: [] })).toMatch(/at least one weekday/i);
    expect(invalid({ ...valid, repeatWeekdays: [7] })).toMatch(/at least one weekday/i);
    expect(invalid({ ...valid, repeatWeekdays: [-1] })).toMatch(/at least one weekday/i);
    expect(invalid({ ...valid, repeatWeekdays: [1.5] })).toMatch(/at least one weekday/i);
  });

  it("rejects overlapping sessions on one day", () => {
    expect(
      invalid({
        ...valid,
        sessions: [
          { date: "2026-11-07", startTime: "09:00", endTime: "12:00" },
          { date: "2026-11-07", startTime: "11:00", endTime: "14:00" },
        ],
      }),
    ).toMatch(/overlap/);
  });
});

async function setup(status: "ENROLLING" | "ACTIVE" | "COMPLETED" = "ACTIVE") {
  const club = await prisma.club.create({
    data: { name: "Schedule Club", inviteCode: `CODE${Math.random()}` },
  });
  const admin = await signUp({
    email: `admin-${Math.random()}@example.com`,
    password: "password123",
    name: "Admin",
  });
  const member = await signUp({
    email: `member-${Math.random()}@example.com`,
    password: "password123",
    name: "Member",
  });
  for (const [user, role] of [
    [admin, "ADMIN"],
    [member, "MEMBER"],
  ] as const) {
    await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role,
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });
  }
  const tournament = await prisma.tournament.create({
    data: {
      clubId: club.id,
      title: "Open",
      format: "SINGLES",
      status,
      structure: "SINGLE_ELIMINATION",
    },
  });
  return { admin, member, tournament };
}

describe("setScheduleConfig", () => {
  it("stores the sessions, minutes and timezone, ordered by date", async () => {
    const { admin, tournament } = await setup();
    const saved = await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      ...valid,
      sessions: [SUN, SAT],
    });
    expect(saved.matchMinutes).toBe(20);
    expect(saved.timeZone).toBe("Europe/London");
    expect(saved.sessions.map((s) => s.date)).toEqual(["2026-11-07", "2026-11-08"]);
  });

  it("stores the weekdays extra sessions fall on, sorted", async () => {
    const { admin, tournament } = await setup();
    const saved = await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      ...valid,
      repeatWeekdays: [6, 3],
    });
    expect(saved.repeatWeekdays).toBe("3,6");
  });

  it("stores every day as nothing, and treats an omitted list the same", async () => {
    const { admin, tournament } = await setup();
    const everyDay = await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      ...valid,
      repeatWeekdays: [0, 1, 2, 3, 4, 5, 6],
    });
    expect(everyDay.repeatWeekdays).toBeNull();
    const omitted = await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      ...valid,
    });
    expect(omitted.repeatWeekdays).toBeNull();
  });

  it("clears the weekdays along with the rest of the plan", async () => {
    const { admin, tournament } = await setup();
    await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      ...valid,
      repeatWeekdays: [3],
    });
    const cleared = await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      timeZone: null,
      matchMinutes: null,
      sessions: [],
    });
    expect(cleared.repeatWeekdays).toBeNull();
  });

  it("replaces the previous sessions instead of adding to them", async () => {
    const { admin, tournament } = await setup();
    await setScheduleConfig({ tournamentId: tournament.id, requestedByUserId: admin.id, ...valid });
    const saved = await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      ...valid,
      sessions: [SUN],
    });
    expect(saved.sessions).toHaveLength(1);
    expect(await prisma.tournamentSession.count()).toBe(1);
  });

  it("clears the whole plan when sent nothing", async () => {
    const { admin, tournament } = await setup();
    await setScheduleConfig({ tournamentId: tournament.id, requestedByUserId: admin.id, ...valid });
    const cleared = await setScheduleConfig({
      tournamentId: tournament.id,
      requestedByUserId: admin.id,
      timeZone: null,
      matchMinutes: null,
      sessions: [],
    });
    expect(cleared).toMatchObject({ matchMinutes: null, timeZone: null, sessions: [] });
  });

  it("leaves the saved plan alone when the new one is invalid", async () => {
    const { admin, tournament } = await setup();
    await setScheduleConfig({ tournamentId: tournament.id, requestedByUserId: admin.id, ...valid });
    await expect(
      setScheduleConfig({
        tournamentId: tournament.id,
        requestedByUserId: admin.id,
        ...valid,
        matchMinutes: 999,
      }),
    ).rejects.toBeInstanceOf(InvalidScheduleError);
    expect(await prisma.tournamentSession.count()).toBe(2);
  });

  it("is for club admins only", async () => {
    const { member, tournament } = await setup();
    await expect(
      setScheduleConfig({ tournamentId: tournament.id, requestedByUserId: member.id, ...valid }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("is not allowed once the tournament is finished", async () => {
    const { admin, tournament } = await setup("COMPLETED");
    await expect(
      setScheduleConfig({ tournamentId: tournament.id, requestedByUserId: admin.id, ...valid }),
    ).rejects.toBeInstanceOf(TournamentArchivedError);
  });
});
