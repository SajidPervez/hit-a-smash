import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ScheduleConfigForm from "./ScheduleConfigForm";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const empty = { matchMinutes: null, timeZone: null, repeatWeekdays: null, sessions: [] };
const saved = {
  matchMinutes: 20,
  timeZone: "Europe/London",
  repeatWeekdays: [3] as number[] | null, // Wednesdays
  sessions: [{ date: "2026-11-07", startTime: "09:00", endTime: "13:00" }],
};

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

const lastBody = () => {
  const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [
    string,
    RequestInit,
  ];
  return { url, init, body: JSON.parse(String(init.body)) };
};

describe("ScheduleConfigForm", () => {
  it("adds sessions a day apart, copying the last one's hours, and saves them", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ tournament: {} }), { status: 200 }),
    );
    render(
      <ScheduleConfigForm tournamentId="t1" initial={empty} defaultDate="2026-11-07" />,
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Timezone"), "Europe/London");
    await user.click(screen.getByRole("button", { name: "Add session" }));
    await user.click(screen.getByRole("button", { name: "Add session" }));
    expect(screen.getByLabelText("Session 1")).toHaveValue("2026-11-07");
    expect(screen.getByLabelText("Session 2")).toHaveValue("2026-11-08");

    await user.click(screen.getByRole("button", { name: "Save court hours" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const { url, init, body } = lastBody();
    expect(url).toBe("/api/tournaments/t1/schedule");
    expect(init.method).toBe("PUT");
    expect(body).toEqual({
      timeZone: "Europe/London",
      matchMinutes: 20,
      // Nothing picked, so extra sessions follow the last session's weekday (a Sunday).
      repeatWeekdays: [0],
      sessions: [
        { date: "2026-11-07", startTime: "18:00", endTime: "21:00" },
        { date: "2026-11-08", startTime: "18:00", endTime: "21:00" },
      ],
    });
  });

  it("falls back to this device's timezone when left blank", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response("{}", { status: 200 }),
    );
    render(
      <ScheduleConfigForm tournamentId="t1" initial={empty} defaultDate="2026-11-07" />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Add session" }));
    await user.click(screen.getByRole("button", { name: "Save court hours" }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(typeof lastBody().body.timeZone).toBe("string");
    expect(lastBody().body.timeZone.length).toBeGreaterThan(0);
  });

  it("removes a session", async () => {
    render(
      <ScheduleConfigForm tournamentId="t1" initial={saved} defaultDate="2026-11-07" />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Remove session 1" }));
    expect(screen.queryByLabelText("Session 1")).not.toBeInTheDocument();
  });

  it("shows the server's reason and doesn't refresh when a save is refused", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ error: "Sessions overlap" }), { status: 400 }),
    );
    render(
      <ScheduleConfigForm tournamentId="t1" initial={saved} defaultDate="2026-11-07" />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Save court hours" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Sessions overlap");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("clears the whole plan", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response("{}", { status: 200 }),
    );
    render(
      <ScheduleConfigForm tournamentId="t1" initial={saved} defaultDate="2026-11-07" />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Clear" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(lastBody().body).toEqual({
      timeZone: null,
      matchMinutes: null,
      repeatWeekdays: null,
      sessions: [],
    });
  });

  it("only offers Clear once a plan has been saved", () => {
    render(
      <ScheduleConfigForm tournamentId="t1" initial={empty} defaultDate="2026-11-07" />,
    );
    expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
  });

  describe("weekdays for extra sessions", () => {
    const checked = () =>
      (["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const).filter(
        (day) => (screen.getByRole("checkbox", { name: day }) as HTMLInputElement).checked,
      );

    it("starts from the weekday of the last session until a day is picked", async () => {
      render(
        <ScheduleConfigForm tournamentId="t1" initial={empty} defaultDate="2026-11-04" />,
      );
      const user = userEvent.setup();
      expect(checked()).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Add session" })); // Wed 4 Nov
      expect(checked()).toEqual(["Wed"]);
      expect(screen.getByText(/adds more on Wednesdays/)).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Add session" })); // Thu 5 Nov
      expect(checked()).toEqual(["Thu"]);
    });

    it("lets an admin add a second weekday and saves both", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
        new Response("{}", { status: 200 }),
      );
      render(
        <ScheduleConfigForm tournamentId="t1" initial={empty} defaultDate="2026-11-04" />,
      );
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Add session" }));
      await user.click(screen.getByRole("checkbox", { name: "Sat" }));
      expect(screen.getByText(/adds more on Wednesdays and Saturdays/)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Save court hours" }));

      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(lastBody().body.repeatWeekdays).toEqual([3, 6]);
    });

    it("stops following the last session once a day has been picked", async () => {
      render(
        <ScheduleConfigForm tournamentId="t1" initial={empty} defaultDate="2026-11-04" />,
      );
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Add session" }));
      await user.click(screen.getByRole("checkbox", { name: "Fri" }));
      await user.click(screen.getByRole("button", { name: "Add session" }));
      expect(checked()).toEqual(["Wed", "Fri"]);
    });

    it("shows a saved choice as it was saved", () => {
      render(
        <ScheduleConfigForm tournamentId="t1" initial={saved} defaultDate="2026-11-07" />,
      );
      expect(checked()).toEqual(["Wed"]);
    });

    it("shows every day for a plan saved before weekdays existed", () => {
      render(
        <ScheduleConfigForm
          tournamentId="t1"
          initial={{ ...saved, repeatWeekdays: null }}
          defaultDate="2026-11-07"
        />,
      );
      expect(checked()).toHaveLength(7);
      expect(screen.getByText(/adds more on every day/)).toBeInTheDocument();
    });

    it("sends an empty list when every day is unticked, so the server can say why", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
        new Response(JSON.stringify({ error: "Pick at least one weekday for extra sessions" }), {
          status: 400,
        }),
      );
      render(
        <ScheduleConfigForm tournamentId="t1" initial={saved} defaultDate="2026-11-07" />,
      );
      const user = userEvent.setup();
      await user.click(screen.getByRole("checkbox", { name: "Wed" }));
      await user.click(screen.getByRole("button", { name: "Save court hours" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Pick at least one weekday");
      expect(lastBody().body.repeatWeekdays).toEqual([]);
    });
  });
});
