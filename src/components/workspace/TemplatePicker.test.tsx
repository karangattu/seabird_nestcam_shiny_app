import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TemplatePicker } from "./TemplatePicker";
import type { AnnotationTemplate } from "@/lib/annotation-data";

const template: AnnotationTemplate = {
  id: "t1",
  label: "HAPE - AHY - sight (banded: no)",
  species: "HAPE",
  age: "AHY",
  behavior: "sight",
  banded: "no",
};

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("pops the pin star when pinning a template and not when unpinning", () => {
  render(
    <TemplatePicker
      templates={[template]}
      targetSpecies="HAPE"
      selected={template.label}
      recent={[]}
      shortNames={true}
      showPinned={true}
      showRecent={false}
      onSelect={vi.fn()}
    />,
  );

  const pinButton = () => screen.getByRole("button", { name: /pin template/i });
  expect(pinButton()).not.toHaveClass("pin-pop");

  fireEvent.click(pinButton());
  expect(pinButton()).toHaveClass("pin-pop");

  act(() => {
    vi.advanceTimersByTime(260);
  });
  expect(pinButton()).not.toHaveClass("pin-pop");

  fireEvent.click(pinButton());
  expect(pinButton()).not.toHaveClass("pin-pop");
});
