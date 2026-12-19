import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { openWhatsNew, WhatsNewDialog, WHATS_NEW_STORAGE_KEY } from "./WhatsNewDialog";
import { RELEASE_NOTES } from "@/lib/release-notes";
import packageJson from "../../package.json";

const note = {
  version: "9.9.9",
  date: "2026-12-18",
  highlights: [{ title: "Faster review", body: "Frames load sooner." }],
};

describe("WhatsNewDialog", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows the notes the first time a version is opened", () => {
    render(<WhatsNewDialog note={note} />);
    expect(screen.getByRole("heading", { name: /what.s new/i })).toBeInTheDocument();
    expect(screen.getByText("Faster review")).toBeInTheDocument();
    expect(screen.getByText(/Version 9\.9\.9/)).toBeInTheDocument();
  });

  it("stays closed after it has been dismissed for that version", async () => {
    const { unmount } = render(<WhatsNewDialog note={note} />);
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByText("Faster review")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe("9.9.9");

    unmount();
    render(<WhatsNewDialog note={note} />);
    expect(screen.queryByText("Faster review")).not.toBeInTheDocument();
  });

  it("shows again when a newer version ships", () => {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, "9.9.8");
    render(<WhatsNewDialog note={note} />);
    expect(screen.getByText("Faster review")).toBeInTheDocument();
  });

  it("can be reopened on request after dismissal", () => {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, "9.9.9");
    render(<WhatsNewDialog note={note} />);
    expect(screen.queryByText("Faster review")).not.toBeInTheDocument();
    act(() => openWhatsNew());
    expect(screen.getByText("Faster review")).toBeInTheDocument();
  });

  it("never announces a version newer than the app itself", () => {
    const [major, minor, patch] = RELEASE_NOTES[0].version.split(".").map(Number);
    const [appMajor, appMinor, appPatch] = packageJson.version.split(".").map(Number);
    const notes = major * 1e6 + minor * 1e3 + patch;
    const app = appMajor * 1e6 + appMinor * 1e3 + appPatch;
    expect(notes).toBeLessThanOrEqual(app);
  });
});
