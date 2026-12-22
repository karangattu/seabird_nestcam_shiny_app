"use client";

import { useEffect, useRef } from "react";

export const PETREL_FLIGHT_MS = 4600;
const FRAME_W = 116;
const FLAP_FRAMES = [0, 1, 2, 3, 4];
const FRAME_BOB = [2.5, 0.5, -3.5, -1.0, 1.5, 0];
const GLIDE_FRAME = 5;
const FLAP_MS = 72;

export function samplePetrelFlight(t: number) {
  const clamped = Math.max(0, Math.min(1, t));
  const elapsed = clamped * PETREL_FLIGHT_MS;
  let frame = GLIDE_FRAME;
  let y = 26;
  let pitch = 0;
  let scaleY = 1;

  if (clamped < 0.24) {
    frame = FLAP_FRAMES[Math.floor(elapsed / FLAP_MS) % FLAP_FRAMES.length];
    const p = clamped / 0.24;
    y = 56 - Math.sin(p * Math.PI * 0.5) * 30 + FRAME_BOB[frame];
    pitch = -7 * (1 - p) - 2 * p;
  } else if (clamped < 0.56) {
    const p = (clamped - 0.24) / 0.32;
    y = 26 + Math.sin(p * Math.PI) * 38;
    pitch = Math.sin(p * Math.PI * 1.4 - 0.35) * 9;
    scaleY = 1 - Math.sin(p * Math.PI) * 0.07;
  } else if (clamped < 0.74) {
    const local = elapsed - 0.56 * PETREL_FLIGHT_MS;
    frame = FLAP_FRAMES[Math.floor(local / FLAP_MS) % FLAP_FRAMES.length];
    const p = (clamped - 0.56) / 0.18;
    y = 54 - Math.sin(p * Math.PI * 0.5) * 28 + FRAME_BOB[frame];
    pitch = -6 + p * 2;
  } else {
    const p = (clamped - 0.74) / 0.26;
    y = 26 + p * p * 18;
    pitch = -2 + p * 8;
    scaleY = 1 - Math.sin(p * Math.PI * 0.8) * 0.06;
  }

  return { frame, y, pitch, scaleY };
}

export function GlidingSeabird() {
  const spriteRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const sprite = spriteRef.current;
    if (!sprite) return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    let rafId = 0;
    let start: number | null = null;
    const stageWidth = sprite.parentElement?.parentElement?.clientWidth || window.innerWidth || 640;

    const tick = (now: number) => {
      if (start === null) start = now;
      const t = Math.min(1, (now - start) / PETREL_FLIGHT_MS);
      const x = -130 + t * (stageWidth + 260);
      const { frame, y, pitch, scaleY } = samplePetrelFlight(t);
      sprite.style.backgroundPosition = `${-frame * FRAME_W}px 0`;
      sprite.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${pitch.toFixed(1)}deg) scaleY(${scaleY.toFixed(3)})`;
      if (t < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <span className="gliding-seabird" aria-hidden="true">
      <span ref={spriteRef} className="petrel-sprite" />
    </span>
  );
}
