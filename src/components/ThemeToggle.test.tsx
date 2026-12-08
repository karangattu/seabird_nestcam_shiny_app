import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { THEME_STORAGE_KEY, ThemeToggle } from "./ThemeToggle";

function mockMatchMedia(matchesDark: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" ? matchesDark : false,
      media: query,
      onchange: null,
      addEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

describe("ThemeToggle", () => {
  afterEach(() => {
    document.querySelector('meta[name="color-scheme"]')?.remove();
  });

  test("defaults to system preference (light dark) and toggles override cleanly", async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();

    render(<ThemeToggle />);

    const meta = document.querySelector('meta[name="color-scheme"]');
    expect(meta).toHaveAttribute("content", "light dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();

    const button = screen.getByRole("button", { name: /switch to dark mode/i });
    await user.click(button);

    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(meta).toHaveAttribute("content", "dark");
    expect(screen.getByRole("button", { name: /switch to light mode/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /switch to light mode/i }));

    // Matches system preference again, so stored override is removed and meta reverts to "light dark".
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(meta).toHaveAttribute("content", "light dark");
    expect(screen.getByRole("button", { name: /switch to dark mode/i })).toBeInTheDocument();
  });

  test("restores stored dark override when system preference is light", () => {
    mockMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");

    render(<ThemeToggle />);

    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute("content", "dark");
    expect(screen.getByRole("button", { name: /switch to light mode/i })).toHaveAttribute("aria-pressed", "true");
  });
});
