import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ReviewProgressProvider } from "../ReviewProgress";
import { SavedAnnotationsTable } from "./SavedAnnotationsTable";
import type { SessionAnnotation } from "./types";

const sampleRow = (id: string): SessionAnnotation => ({
  id,
  "Start Filename": "a1.jpg",
  "End Filename": "a2.jpg",
  "Camera Location": "LOC",
  "Camera Unit": "UNIT",
  "Retrieval Date": "2026-12-22",
  Category: "seabird",
  Species: "HAPE",
  Age: "AHY",
  Banded: "no",
  Behavior: "sight",
  Quality: "",
  "Sequence Start Time": "",
  "Sequence End Time": "",
  "Is Single Image": "false",
  "Reviewer Name": "REV",
  Notes: "",
  syncState: "pending",
  hasSynced: false,
  revision: 1,
});

const baseProps = {
  savedRow: null,
  isOnline: true,
  isSyncing: false,
  pendingCount: 0,
  failedCount: 0,
  onClearLocalSession: vi.fn(),
  onExportLocalCsv: vi.fn(),
  onUndoLastAnnotation: vi.fn(),
  onRetrySync: vi.fn(),
  onBeginEditAnnotation: vi.fn(),
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("exits rows before deleting on delete click and undo last, ignoring repeat clicks", () => {
  const onDeleteAnnotation = vi.fn();
  const row = sampleRow("row-1");
  const { container } = render(
    <SavedAnnotationsTable
      {...baseProps}
      annotations={[row]}
      visibleAnnotations={[row]}
      onDeleteAnnotation={onDeleteAnnotation}
    />,
  );

  const tr = () => container.querySelector("tbody tr");
  fireEvent.click(screen.getByRole("button", { name: "Delete annotation" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete annotation" }));
  expect(tr()).toHaveClass("row-exiting");
  expect(onDeleteAnnotation).not.toHaveBeenCalled();

  act(() => {
    vi.advanceTimersByTime(180);
  });
  expect(onDeleteAnnotation).toHaveBeenCalledTimes(1);
  expect(onDeleteAnnotation).toHaveBeenCalledWith("row-1");

  onDeleteAnnotation.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Undo last" }));
  expect(tr()).toHaveClass("row-exiting");
  expect(onDeleteAnnotation).not.toHaveBeenCalled();

  act(() => {
    vi.advanceTimersByTime(180);
  });
  expect(onDeleteAnnotation).toHaveBeenCalledTimes(1);
  expect(onDeleteAnnotation).toHaveBeenCalledWith("row-1");
});

test("ticks the sync count badge when pending count changes and confirms CSV export", () => {
  const row = sampleRow("row-1");
  const { container, rerender } = render(
    <SavedAnnotationsTable
      {...baseProps}
      annotations={[row]}
      visibleAnnotations={[row]}
      pendingCount={1}
      csvExportCount={0}
      onDeleteAnnotation={vi.fn()}
    />,
  );

  const badge = () => container.querySelector(".sync-count-badge");
  const exportBtn = () => screen.getByRole("button", { name: "Export CSV" });
  expect(badge()).not.toHaveClass("tick");
  expect(exportBtn()).not.toHaveClass("action-confirmed");

  rerender(
    <SavedAnnotationsTable
      {...baseProps}
      annotations={[row]}
      visibleAnnotations={[row]}
      pendingCount={2}
      csvExportCount={1}
      onDeleteAnnotation={vi.fn()}
    />,
  );
  expect(badge()).toHaveClass("tick");
  expect(exportBtn()).toHaveClass("action-confirmed");

  act(() => {
    vi.advanceTimersByTime(220);
  });
  expect(badge()).not.toHaveClass("tick");

  act(() => {
    vi.advanceTimersByTime(650);
  });
  expect(exportBtn()).not.toHaveClass("action-confirmed");
});

test("formats quality labels and reflects second-opinion flag state", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input) => {
      const url = String(input);
      if (url.includes("/rest/v1/review_flags")) {
        return Response.json([{ id: "row-flagged", reviewer_name: "REV" }]);
      }
      return Response.json([]);
    }),
  );

  const row: SessionAnnotation = {
    ...sampleRow("row-flagged"),
    Quality: "good_placement",
    syncState: "synced",
    hasSynced: true,
  };

  render(
    <ReviewProgressProvider>
      <SavedAnnotationsTable
        {...baseProps}
        annotations={[row]}
        visibleAnnotations={[row]}
        onDeleteAnnotation={vi.fn()}
      />
    </ReviewProgressProvider>,
  );

  expect(screen.getByText("Seabird (Good Placement)")).toBeInTheDocument();
  const flagBtn = screen.getByRole("button", { name: "Request second opinion" });
  await act(async () => {
    await Promise.resolve();
  });
  expect(flagBtn).toHaveAttribute("aria-pressed", "true");
});
