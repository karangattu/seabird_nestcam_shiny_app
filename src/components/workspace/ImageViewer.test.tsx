import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ImageViewer } from "./ImageViewer";
import type { LocalImage } from "./types";

const image = { id: "1", name: "frame-1.jpg", url: "blob:1" } as LocalImage;

const baseProps = {
  images: [image],
  currentIndex: 0,
  currentImage: image,
  timeLabel: "10:00",
  markedStartIndex: null,
  markedEndIndex: null,
  isSingleImage: false,
  hasMarkedRange: false,
  selectedRangeLabel: "",
  isPlaying: false,
  onPlayingChange: vi.fn(),
  onPreviousImage: vi.fn(),
  onNextImage: vi.fn(),
  onMarkStart: vi.fn(),
  onMarkEnd: vi.fn(),
  onToggleSingleImage: vi.fn(),
  onResetMarks: vi.fn(),
};

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("animates adjustments popover opening and applies smooth zoom only after button clicks", () => {
  const { container } = render(<ImageViewer {...baseProps} />);
  const img = () => container.querySelector(".viewer-image");
  expect(img()).not.toHaveClass("viewer-image--smooth-zoom");

  fireEvent.click(screen.getByRole("button", { name: "Image adjustments" }));
  const popover = container.querySelector(".adjustments-popover-bar");
  expect(popover).toHaveClass("opening");

  act(() => {
    vi.advanceTimersByTime(200);
  });
  expect(popover).not.toHaveClass("opening");

  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(img()).toHaveClass("viewer-image--smooth-zoom");

  act(() => {
    vi.advanceTimersByTime(200);
  });
  expect(img()).not.toHaveClass("viewer-image--smooth-zoom");
});

test("exposes aria-pressed on mark buttons, aligns fullscreen close styling, and ignores shortcuts while a modal dialog is open", () => {
  const onPlayingChange = vi.fn();
  const second = { id: "2", name: "frame-2.jpg", url: "blob:2" } as LocalImage;
  const { rerender } = render(
    <>
      <ImageViewer
        {...baseProps}
        images={[image, second]}
        markedStartIndex={0}
        onPlayingChange={onPlayingChange}
      />
      <dialog open data-testid="other-modal">
        <p>Modal content</p>
      </dialog>
    </>,
  );

  expect(screen.getByRole("button", { name: "Start" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "End" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Single" })).toHaveAttribute("aria-pressed", "false");

  fireEvent.keyDown(window, { key: " " });
  expect(onPlayingChange).not.toHaveBeenCalled();

  rerender(
    <ImageViewer
      {...baseProps}
      images={[image, second]}
      markedStartIndex={0}
      onPlayingChange={onPlayingChange}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Expand image" }));
  const closeBtn = screen.getByRole("button", { name: "Close" });
  expect(closeBtn).toHaveClass("button", "viewer-control-btn");
  expect(screen.getByRole("button", { name: "Reset zoom in fullscreen" })).toBeInTheDocument();
});
