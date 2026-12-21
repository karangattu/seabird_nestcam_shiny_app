import { useEffect, useState } from "react";

/**
 * True for `ms` after `key` changes to a truthy value, and never on mount.
 * Gating one-shot animations this way stops them replaying when an element
 * remounts or the workspace is hidden and shown again.
 */
export function usePulse(key: string | number | boolean | null | undefined, ms: number): boolean {
  const [previous, setPrevious] = useState(key);
  const [active, setActive] = useState(false);

  if (key !== previous) {
    setPrevious(key);
    setActive(!!key);
  }

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setActive(false), ms);
    return () => clearTimeout(timer);
  }, [active, key, ms]);

  return active;
}
