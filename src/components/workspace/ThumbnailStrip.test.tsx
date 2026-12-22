import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ThumbnailStrip } from "./ThumbnailStrip";
import type { LocalImage } from "./types";

afterEach(() => {
  vi.useRealTimers();
});

const load = (prefix: string) =>
  [1, 2, 3].map((n) => ({ id: `${prefix}${n}`, name: `${prefix}${n}.jpg`, url: "blob:x" }) as LocalImage);

test("only a frame reviewed in the open folder gets the badge pop", () => {
  const props = {
    filter: "all" as const, setFilter: vi.fn(), currentIndex: 0,
    markedStartIndex: null, markedEndIndex: null, onSelectIndex: vi.fn(),
  };
  const images = load("a");
  const { container, rerender } = render(
    <ThumbnailStrip {...props} images={images} reviewedNames={new Set(["a1.jpg"])} />,
  );
  const fresh = () => container.querySelectorAll(".thumbnail-badge.fresh").length;
  expect(fresh()).toBe(0);
  rerender(<ThumbnailStrip {...props} images={images} reviewedNames={new Set(["a1.jpg", "a2.jpg"])} />);
  expect(fresh()).toBe(1);
  rerender(<ThumbnailStrip {...props} images={load("b")} reviewedNames={new Set(["b1.jpg", "b2.jpg"])} />);
  expect(fresh()).toBe(0);
});

test("Next unreviewed pulses the target thumbnail and clears after 450ms", () => {
  vi.useFakeTimers();
  const images = load("a");
  const { container } = render(
    <ThumbnailStrip
      filter="all"
      setFilter={vi.fn()}
      images={images}
      currentIndex={0}
      markedStartIndex={null}
      markedEndIndex={null}
      reviewedNames={new Set(["a1.jpg"])}
      onSelectIndex={vi.fn()}
    />,
  );
  const thumbs = () => container.querySelectorAll(".thumbnail");
  expect(thumbs()[1]).not.toHaveClass("jump-focus");

  fireEvent.click(screen.getByRole("button", { name: "Next unreviewed" }));
  expect(thumbs()[1]).toHaveClass("jump-focus");

  act(() => {
    vi.advanceTimersByTime(450);
  });
  expect(thumbs()[1]).not.toHaveClass("jump-focus");
});
