"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export const THEME_STORAGE_KEY = "seabird-color-scheme";

type ExplicitScheme = "light" | "dark";

function getSystemScheme(): ExplicitScheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStoredScheme(): ExplicitScheme | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function applySchemeMeta(scheme: ExplicitScheme | null) {
  if (typeof document === "undefined") return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "color-scheme";
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", scheme ?? "light dark");
}

export function ThemeToggle() {
  const [storedScheme, setStoredScheme] = useState<ExplicitScheme | null>(null);
  const [systemScheme, setSystemScheme] = useState<ExplicitScheme>("light");

  useEffect(() => {
    const initialStored = readStoredScheme();
    const initialSystem = getSystemScheme();
    setStoredScheme(initialStored);
    setSystemScheme(initialSystem);
    applySchemeMeta(initialStored);

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const handleMediaChange = (event: MediaQueryListEvent) => {
      setSystemScheme(event.matches ? "dark" : "light");
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const nextStored =
        event.newValue === "light" || event.newValue === "dark" ? event.newValue : null;
      setStoredScheme(nextStored);
      applySchemeMeta(nextStored);
    };

    mediaQuery?.addEventListener("change", handleMediaChange);
    window.addEventListener("storage", handleStorageChange);
    return () => {
      mediaQuery?.removeEventListener("change", handleMediaChange);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  const renderedScheme: ExplicitScheme = storedScheme ?? systemScheme;
  const isDark = renderedScheme === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  function handleToggle() {
    const currentSystem = getSystemScheme();
    setSystemScheme(currentSystem);
    const target: ExplicitScheme = isDark ? "light" : "dark";
    const nextStored: ExplicitScheme | null = target === currentSystem ? null : target;

    try {
      if (nextStored === null) {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, nextStored);
      }
    } catch {
      // Ignore storage errors and still apply to document head
    }

    setStoredScheme(nextStored);
    applySchemeMeta(nextStored);
  }

  return (
    <button
      className="button button-theme"
      type="button"
      onClick={handleToggle}
      aria-label={label}
      title={label}
      aria-pressed={isDark}
    >
      {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      <span className="theme-toggle-text">{isDark ? "Light" : "Dark"}</span>
    </button>
  );
}
