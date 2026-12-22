import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AnnotationForm } from "./AnnotationForm";
import type { AnnotationTemplate } from "@/lib/annotation-data";

const sampleTemplate: AnnotationTemplate = {
  id: "t1",
  label: "HAPE - AHY - ground_call (banded: no)",
  species: "HAPE",
  age: "AHY",
  behavior: "ground_call",
  banded: "no",
};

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

test("pulses observation fields on template apply, nudges missing field, and confirms saved defaults", () => {
  const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    cb(0);
    return 1;
  });
  const onTemplateChange = vi.fn();
  const onSaveFieldDefaults = vi.fn();
  const { rerender } = render(
    <AnnotationForm
      {...baseProps}
      filteredTemplates={[sampleTemplate]}
      missingFields={["Behavior"]}
      saveCount={0}
      onTemplateChange={onTemplateChange}
      onSaveFieldDefaults={onSaveFieldDefaults}
    />,
  );

  fireEvent.change(screen.getByLabelText("Template"), { target: { value: sampleTemplate.label } });
  expect(onTemplateChange).toHaveBeenCalledWith(sampleTemplate.label);
  expect(screen.getByLabelText("Behavior")).toHaveClass("field-applied");
  expect(screen.getByLabelText("Age")).toHaveClass("field-applied");

  act(() => {
    vi.advanceTimersByTime(420);
  });
  expect(screen.getByLabelText("Behavior")).not.toHaveClass("field-applied");

  fireEvent.click(screen.getByRole("button", { name: "Missing Behavior" }));
  expect(screen.getByLabelText("Behavior")).toHaveClass("field-nudge");
  act(() => {
    vi.advanceTimersByTime(650);
  });
  expect(screen.getByLabelText("Behavior")).not.toHaveClass("field-nudge");

  fireEvent.click(screen.getByRole("button", { name: /^Session/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save current defaults" }));
  expect(onSaveFieldDefaults).toHaveBeenCalledTimes(1);
  const confirmed = screen.getByRole("button", { name: "Defaults saved" });
  expect(confirmed).toHaveClass("action-confirmed");

  act(() => {
    vi.advanceTimersByTime(850);
  });
  expect(screen.getByRole("button", { name: "Save current defaults" })).not.toHaveClass("action-confirmed");

  rerender(
    <AnnotationForm
      {...baseProps}
      filteredTemplates={[sampleTemplate]}
      missingFields={[]}
      saveCount={0}
      onTemplateChange={onTemplateChange}
      onSaveFieldDefaults={onSaveFieldDefaults}
    />,
  );
  rafSpy.mockRestore();
});
