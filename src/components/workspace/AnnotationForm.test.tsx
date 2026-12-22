import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AnnotationForm } from "./AnnotationForm";

const baseProps = {
  recent: [],
  skipReviewed: false,
  onSkipChange: vi.fn(),
  choices: {
    cameras: [],
    locations: [],
    species: [],
    behaviors: [],
    ages: [],
    banded: [],
    qualities: [],
    templates: [],
    teamMembers: [],
  },
  qualityOptions: [],
  filteredTemplates: [],
  targetSpecies: "",
  onTargetSpeciesChange: vi.fn(),
  categories: ["seabird"],
  speciesChoices: [],
  selectedTemplate: "",
  draft: {
    cameraLocation: "LOC",
    cameraUnit: "UNIT",
    reviewerName: "REV",
    retrievalDate: "2026-12-21",
    category: "seabird",
    quality: "good_placement",
    species: "HAPE",
    age: "AHY",
    banded: "no",
    behavior: "ground_call",
    notes: "",
  },
  zone: "UTC",
  onZoneChange: vi.fn(),
  timeHint: "",
  sequenceStartTime: "",
  sequenceEndTime: "",
  missingFields: [],
  editingAnnotation: null,
  canSubmitAnnotation: true,
  syncStatus: "idle" as const,
  syncMessage: "",
  isOnline: true,
  onTemplateChange: vi.fn(),
  onUpdateDraft: vi.fn(),
  onCategoryChange: vi.fn(),
  onSequenceStartTimeChange: vi.fn(),
  onSequenceEndTimeChange: vi.fn(),
  onSaveFieldDefaults: vi.fn(),
  onResetFieldDefaults: vi.fn(),
  onSaveAnnotation: vi.fn(),
  onCancelEditAnnotation: vi.fn(),
  onResetForm: vi.fn(),
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("toggles is-saved on the save wrapper only during the save flash", () => {
  const { container, rerender } = render(<AnnotationForm {...baseProps} saveCount={0} />);
  const wrap = () => container.querySelector(".save-button-wrap");
  const flash = () => container.querySelector(".save-flash");

  expect(wrap()).not.toHaveClass("is-saved");
  expect(flash()).toBeNull();

  rerender(<AnnotationForm {...baseProps} saveCount={1} />);
  expect(wrap()).toHaveClass("is-saved");
  expect(flash()).not.toBeNull();

  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(wrap()).not.toHaveClass("is-saved");
  expect(flash()).toBeNull();
});
