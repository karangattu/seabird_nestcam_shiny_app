import { describe, expect, test } from "vitest";
import { buildQualityOptions, fallbackChoices } from "./annotation-data";
import { DEFAULT_FIELD_RULES, resolveFieldDefaults } from "./annotation-defaults";
import { createDefaultDraft, getMissingFields, normalizeDraft } from "@/components/workspace/types";

describe("annotation defaults and placement quality rules", () => {
  test("defaults banded to no while preserving explicit stored values", () => {
    expect(createDefaultDraft().banded).toBe("no");
    expect(normalizeDraft({ cameraUnit: "CAM-1" }).banded).toBe("no");
    expect(normalizeDraft({ banded: "yes" }).banded).toBe("yes");
    expect(normalizeDraft({ banded: "" }).banded).toBe("");
    expect(resolveFieldDefaults(fallbackChoices, DEFAULT_FIELD_RULES).banded).toBe("no");
  });

  test("includes good_placement and bad_placement without duplicating existing items", () => {
    const options = buildQualityOptions([
      { quality: "malfunction" },
      { quality: "bad_placement" },
      { quality: "no_flash" },
    ]);
    expect(options.map((item) => item.quality)).toEqual([
      "good_placement",
      "bad_placement",
      "malfunction",
      "no_flash",
    ]);
  });

  test("requires species and behavior when quality is good_placement, allows quality-only otherwise", () => {
    const base = {
      ...createDefaultDraft(),
      cameraLocation: "Site",
      cameraUnit: "Cam",
      retrievalDate: "2026-10-01",
      reviewerName: "Reviewer",
    };
    expect(getMissingFields({ ...base, quality: "good_placement" })).toEqual(["Species", "Behavior"]);
    expect(getMissingFields({ ...base, quality: "bad_placement" })).toEqual([]);
    expect(getMissingFields({ ...base, quality: "malfunction" })).toEqual([]);
  });
});
