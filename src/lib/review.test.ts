import { expect, test } from "vitest";
import { coveredNames } from "./review";

const batch = { camera_location: "North", camera_unit: "1", retrieval_date: "2026-10-04" };
const row = { ...batch, id: "a", start_filename: "A", end_filename: "C" };

test("does not match other cameras, sites, dates, or unassigned frames", () => {
  for (const key of Object.keys(batch)) {
    for (const value of ["", "other"]) {
      expect(coveredNames(["A","B","C"], {...batch, [key]:value}, [row]).size).toBe(0);
    }
  }
});
test("counts a union of ranges once and skips ambiguous names", () => {
  expect([...coveredNames(["A","B","B","C","D"], batch, [row, {...row, start_filename:"C", end_filename:"D"}])]).toEqual(["A","C","D"]);
});
