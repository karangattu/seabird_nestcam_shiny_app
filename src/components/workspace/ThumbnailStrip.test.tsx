import { render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ThumbnailStrip } from "./ThumbnailStrip";
import type { LocalImage } from "./types";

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
