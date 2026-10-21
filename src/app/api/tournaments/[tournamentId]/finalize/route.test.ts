import { describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => {
  class MockKnockoutCutoffTooLargeError extends Error {}

  return {
    requireUser: vi.fn(),
    finalizeTournament: vi.fn(),
    KnockoutCutoffTooLargeError: MockKnockoutCutoffTooLargeError,
  };
});

vi.mock("@/server/auth/requestAuth", () => ({
  requireUser: mocks.requireUser,
  UnauthorizedError: class UnauthorizedError extends Error {},
}));
vi.mock("@/server/tournaments/tournamentService", () => ({
  finalizeTournament: mocks.finalizeTournament,
  previewPairing: vi.fn(),
  OddPlayerStrategyRequiredError: class OddPlayerStrategyRequiredError extends Error {},
  WaitingForEvenPlayersError: class WaitingForEvenPlayersError extends Error {},
  TournamentNotFoundError: class TournamentNotFoundError extends Error {},
  NotEnrollingError: class NotEnrollingError extends Error {},
  NotEnoughEnrolledError: class NotEnoughEnrolledError extends Error {},
  ForbiddenError: class ForbiddenError extends Error {},
  KnockoutCutoffTooLargeError: mocks.KnockoutCutoffTooLargeError,
}));

describe("POST /api/tournaments/:tournamentId/finalize", () => {
  it("returns the cutoff error as JSON instead of an empty 500 response", async () => {
    mocks.requireUser.mockResolvedValue({ id: "admin-1" });
    mocks.finalizeTournament.mockRejectedValue(
      new mocks.KnockoutCutoffTooLargeError(
        "Tournament t1's knockout cutoff (4) exceeds the 3 entrant(s) finalizing would produce. Enroll more members or create a tournament with a smaller cutoff.",
      ),
    );

    const response = await POST(
      new Request("http://localhost/api/tournaments/t1/finalize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ groups: [] }),
      }),
      { params: Promise.resolve({ tournamentId: "t1" }) },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: expect.stringContaining("create a tournament with a smaller cutoff"),
    });
  });
});
