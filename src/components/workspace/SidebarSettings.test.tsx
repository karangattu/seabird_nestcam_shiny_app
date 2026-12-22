import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SidebarSection } from "./SidebarSettings";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("SidebarSection adds opening only when toggled open and clears after 220ms", () => {
  const { container, rerender } = render(
    <SidebarSection section="notes" summary="Optional" open={true} onToggle={vi.fn()}>
      <input aria-label="Notes" />
    </SidebarSection>,
  );
  const body = () => container.querySelector(".sidebar-section-body");
  expect(body()).not.toHaveClass("opening");

  rerender(
    <SidebarSection section="notes" summary="Optional" open={false} onToggle={vi.fn()}>
      <input aria-label="Notes" />
    </SidebarSection>,
  );
  expect(body()).toHaveAttribute("hidden");
  expect(body()).not.toHaveClass("opening");

  rerender(
    <SidebarSection section="notes" summary="Optional" open={true} onToggle={vi.fn()}>
      <input aria-label="Notes" />
    </SidebarSection>,
  );
  expect(body()).not.toHaveAttribute("hidden");
  expect(body()).toHaveClass("opening");

  act(() => {
    vi.advanceTimersByTime(220);
  });
  expect(body()).not.toHaveClass("opening");
});
