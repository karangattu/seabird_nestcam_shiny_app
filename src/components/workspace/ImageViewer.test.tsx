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
