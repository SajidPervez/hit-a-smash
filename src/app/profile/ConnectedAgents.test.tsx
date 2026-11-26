import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConnectedAgents from "./ConnectedAgents";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));

const agents = [
  { clientId: "mcp_1", clientName: "Claude", canWrite: true, lastActive: "26 Nov 2026" },
  { clientId: "mcp_2", clientName: "ChatGPT", canWrite: false, lastActive: "20 Nov 2026" },
];

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("ConnectedAgents", () => {
  it("shows each agent with what it can do and when it was last active", () => {
    render(<ConnectedAgents agents={agents} />);
    expect(screen.getByText("Claude")).toBeInTheDocument();
    expect(screen.getByText("Can make changes")).toBeInTheDocument();
    expect(screen.getByText("Read only")).toBeInTheDocument();
    expect(screen.getByText(/last active 20 nov 2026/i)).toBeInTheDocument();
  });

  it("asks for a second click before disconnecting, then refreshes", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    render(<ConnectedAgents agents={agents} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Disconnect Claude" }));
    expect(fetch).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/user/connected-agents/mcp_1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("lets the person back out without calling the server", async () => {
    render(<ConnectedAgents agents={agents} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Disconnect ChatGPT" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Disconnect ChatGPT" })).toBeInTheDocument();
  });

  it("shows the error and keeps the agent listed when it fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "That agent isn't connected to your account" }),
    });
    render(<ConnectedAgents agents={agents} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Disconnect Claude" }));
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /isn't connected to your account/i,
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});
