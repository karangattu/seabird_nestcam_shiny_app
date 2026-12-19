import { expect, test } from "vitest";
import { findFrame } from "@/components/workspace/FrameJump";
import {
  coveredNames,
  findLatestReviewedResume,
  findNearestUnreviewedIndex,
  findNextUnreviewedAfterRange,
  findNextUnreviewedIndex,
  findPrevUnreviewedIndex,
  groupUnreviewedEmptySequences,
  resolveEmptySpecies,
} from "./review";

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

test("resumes after the highest-timestamped reviewed photo ignoring earlier skipped frames", () => {
  const images = Array.from({ length: 5000 }, (_, i) => ({
    name: `101_RCNX${String(i + 1).padStart(4, "0")}.JPG`,
    lastModified: Date.UTC(2026, 8, 1) + i * 60_000,
  }));
  const result = findLatestReviewedResume(images, batch, [
    {
      ...batch,
      id: "early",
      start_filename: "101_RCNX0010.JPG",
      end_filename: "101_RCNX0012.JPG",
      sequence_start_time: "2026-09-01 00:09:00",
      sequence_end_time: "2026-09-01 00:11:00",
    },
    {
      ...batch,
      id: "latest",
      start_filename: "101_RCNX4910.JPG",
      end_filename: "101_RCNX4916.JPG",
      sequence_start_time: "2026-09-04 09:49:00",
      sequence_end_time: "2026-09-04 09:55:00",
    },
    {
      ...batch,
      camera_unit: "OTHER",
      id: "other-cam",
      start_filename: "101_RCNX4999.JPG",
      end_filename: "101_RCNX4999.JPG",
      sequence_end_time: "2026-09-09 00:00:00",
    },
  ]);
  expect(result).toMatchObject({
    status: "jumped",
    latestFilename: "101_RCNX4916.JPG",
    latestFrameIndex: 4915,
    targetIndex: 4916,
  });

  expect(
    findLatestReviewedResume(images, batch, [
      { ...batch, id: "end", start_filename: "101_RCNX5000.JPG", end_filename: "101_RCNX5000.JPG" },
    ]),
  ).toMatchObject({ status: "at_end", targetIndex: 4999 });

  expect(
    findLatestReviewedResume(images, batch, [
      { ...batch, id: "outside", start_filename: "102_RCNX0001.JPG", end_filename: "102_RCNX0001.JPG" },
    ]),
  ).toMatchObject({ status: "not_in_chunk", targetIndex: null, latestFilename: "102_RCNX0001.JPG" });
});

test("navigates strictly inside unreviewed indices without wrapping back into reviewed frames", () => {
  const unreviewed = [1, 3, 7, 10];
  expect(findNextUnreviewedIndex(unreviewed, 0)).toBe(1);
  expect(findNextUnreviewedIndex(unreviewed, 3)).toBe(7);
  expect(findNextUnreviewedIndex(unreviewed, 10)).toBeNull();
  expect(findPrevUnreviewedIndex(unreviewed, 10)).toBe(7);
  expect(findPrevUnreviewedIndex(unreviewed, 1)).toBeNull();
  expect(findNearestUnreviewedIndex(unreviewed, 5)).toBe(7);
  expect(findNearestUnreviewedIndex(unreviewed, 12)).toBe(10);

  const images = Array.from({ length: 6 }, (_, i) => ({ name: `f${i}.jpg` }));
  const reviewed = new Set(["f0.jpg", "f2.jpg", "f4.jpg", "f5.jpg"]);
  expect(findNextUnreviewedAfterRange(images, reviewed, 4, 4, { wrap: false })).toBe(3);
  expect(findNextUnreviewedAfterRange(images, reviewed, 4, 4, { wrap: true })).toBe(1);
});

test("groups remaining unreviewed frames into Empty sequences by time gap and reviewed boundaries", () => {
  const base = Date.UTC(2026, 8, 1, 10, 0, 0);
  const images = [
    { name: "f1.jpg", lastModified: base },
    { name: "f2.jpg", lastModified: base + 60_000 },
    { name: "f3.jpg", lastModified: base + 4 * 60_000 },
    { name: "f4.jpg", lastModified: base + 5 * 60_000 },
    { name: "f5.jpg", lastModified: base + 6 * 60_000 },
    { name: "f6.jpg", lastModified: base + 7 * 60_000 },
  ];
  const reviewed = new Set(["f4.jpg"]);
  const sequences = groupUnreviewedEmptySequences(images, reviewed, 2, "UTC");
  expect(sequences).toEqual([
    {
      startIndex: 0,
      endIndex: 1,
      startFilename: "f1.jpg",
      endFilename: "f2.jpg",
      count: 2,
      startTime: "2026-09-01 10:00:00",
      endTime: "2026-09-01 10:01:00",
      isSingleImage: false,
    },
    {
      startIndex: 2,
      endIndex: 2,
      startFilename: "f3.jpg",
      endFilename: "f3.jpg",
      count: 1,
      startTime: "2026-09-01 10:04:00",
      endTime: "2026-09-01 10:04:00",
      isSingleImage: true,
    },
    {
      startIndex: 4,
      endIndex: 5,
      startFilename: "f5.jpg",
      endFilename: "f6.jpg",
      count: 2,
      startTime: "2026-09-01 10:06:00",
      endTime: "2026-09-01 10:07:00",
      isSingleImage: false,
    },
  ]);

  const large = Array.from({ length: 15000 }, (_, i) => ({
    name: `img_${i}.jpg`,
    lastModified: base + i * 30_000,
  }));
  expect(groupUnreviewedEmptySequences(large, new Set(["img_7500.jpg"]), 2, "UTC")).toHaveLength(2);
  expect(resolveEmptySpecies([])).toEqual({ category: "empty", speciesCode: "EMPT" });
});

test("does not substitute an older loaded annotation or a partial range for the latest endpoint", () => {
  const images = ["A", "B", "C"].map(name => ({ name, lastModified: 0 }));
  const early = { ...row, end_filename: "A", sequence_end_time: "2026-04-01 12:00:00" };
  for (const start_filename of ["B", "D"]) {
    const latest = { ...row, start_filename, end_filename: "E", sequence_end_time: "2026-04-02 12:00:00" };
    expect(findLatestReviewedResume(images, batch, [early, latest])).toMatchObject({
      status: "not_in_chunk", latestFilename: "E", targetIndex: null,
    });
  }
});

test("does not join frames across missing timestamps or camera clock resets", () => {
  const images = [10000, 0, 20000, 10000, 130000].map((lastModified, i) => ({ name: String(i), lastModified }));
  expect(groupUnreviewedEmptySequences(images, new Set(), 2, "UTC").map(seq => seq.count)).toEqual([1, 1, 1, 2]);
});

test("groups by camera timestamps even when file times are identical", () => {
  const images = ["10:00:00", "10:02:00", "10:04:01"].map((time, i) => ({
    name: String(i), lastModified: 10000, captureTime: "2026-12-11 " + time,
  }));
  const sequences = groupUnreviewedEmptySequences(images, new Set(), 2, "Pacific/Honolulu");
  expect(sequences.map(item => item.count)).toEqual([2, 1]);
  expect(sequences[0].endTime).toBe("2026-12-11 10:02:00");
});
