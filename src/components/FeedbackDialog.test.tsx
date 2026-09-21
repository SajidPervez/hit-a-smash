import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FeedbackDialog from "./FeedbackDialog";

vi.mock("html-to-image", () => ({
  toJpeg: vi.fn(async () => "data:image/jpeg;base64,QUJD"),
}));

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ id: "fb-1" }), { status: 201 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openDialog() {
  const user = userEvent.setup();
  render(<FeedbackDialog userEmail={null} />);
  await user.click(screen.getByRole("button", { name: /send feedback/i }));
  const dialog = await screen.findByRole("dialog");
  return { user, dialog };
}

describe("FeedbackDialog", () => {
  it("opens with a page capture and submits type, message, email and snapshot", async () => {
    const { user, dialog } = await openDialog();

    // Wait for the capture to complete — the preview appears once it has.
    await within(dialog).findByAltText(/snapshot of the page/i);

    await user.click(within(dialog).getByRole("radio", { name: "Feature" }));
    await user.type(
      within(dialog).getByLabelText(/comments/i),
      "Add confetti on finals",
    );
    await user.type(
      within(dialog).getByLabelText(/your email/i),
      "fan@example.com",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Send feedback" }),
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/feedback");
    const payload = JSON.parse(String(init.body));
    expect(payload).toMatchObject({
      type: "FEATURE",
      message: "Add confetti on finals",
      email: "fan@example.com",
      pageUrl: expect.stringContaining("localhost"),
      screenshot: "data:image/jpeg;base64,QUJD",
    });

    expect(await within(dialog).findByText(/thanks/i)).toBeTruthy();
  });

  it("shows an error when the server rejects the submission", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "Too many feedback submissions" }), {
        status: 429,
      }),
    );
    const { user, dialog } = await openDialog();

    await user.type(
      within(dialog).getByLabelText(/comments/i),
      "Repeated feedback",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Send feedback" }),
    );

    expect(
      await within(dialog).findByText(/too many feedback submissions/i),
    ).toBeTruthy();
  });

  it("still submits when the page capture fails", async () => {
    const { toJpeg } = await import("html-to-image");
    vi.mocked(toJpeg).mockRejectedValueOnce(new Error("capture failed"));
    const { user, dialog } = await openDialog();

    await user.type(
      within(dialog).getByLabelText(/comments/i),
      "No snapshot needed",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Send feedback" }),
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const payload = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(payload.screenshot).toBeUndefined();
  });
});
