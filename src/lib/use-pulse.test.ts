import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { usePulse } from "./use-pulse";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test("pulses only when the key changes to a truthy value", () => {
  const { result, rerender } = renderHook(({ value }) => usePulse(value, 100), { initialProps: { value: true } });
  expect(result.current).toBe(false);
  rerender({ value: false });
  expect(result.current).toBe(false);
  rerender({ value: true });
  expect(result.current).toBe(true);
  act(() => { vi.advanceTimersByTime(100); });
  expect(result.current).toBe(false);
});
