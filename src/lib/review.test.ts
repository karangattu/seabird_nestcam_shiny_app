import { expect, test } from "vitest";
import { findFrame } from "@/components/workspace/FrameJump";
import { coveredNames } from "./review";

const batch = { camera_location: "North", camera_unit: "1", retrieval_date: "2026-10-04" };
const row = { ...batch, id: "a", start_filename: "A", end_filename: "C" };

test("does not match other cameras, sites, dates, or unassigned frames", () => {
  for (const key of Object.keys(batch)) {
    for (const value of ["", "other"]) {
      expect(coveredNames(["A", "B", "C"], { ...batch, [key]: value }, [row]).size).toBe(0);
    }
  }
});
test("counts a union of ranges once and skips ambiguous names", () => {
  expect([
    ...coveredNames(["A", "B", "B", "C", "D"], batch, [row, { ...row, start_filename: "C", end_filename: "D" }]),
  ]).toEqual(["A", "C", "D"]);
});

test("jumps and resolves a range across pages in a 10,000-frame folder", () => {
  const images = Array.from({ length: 10000 }, (_, i) => ({
    name: "frame-" + i + ".jpg",
    id: String(i),
    lastModified: Date.UTC(2026, 1, 1) + i * 60000,
    source: "synology" as const,
    size: 42,
    url: "/img/" + i,
  }));
  expect(findFrame(images, "10000", "UTC")).toBe(9999);
  expect(findFrame(images, "frame-8902.jpg", "UTC")).toBe(8902);
  expect(findFrame(images, "2026-02-02", "UTC")).toBe(1440);
  expect(
    coveredNames(
      images.map((i) => i.name),
      batch,
      [{ ...row, start_filename: images[299].name, end_filename: images[9999].name }],
    ).size,
  ).toBe(9701);
});
