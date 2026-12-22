import { render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { GlidingSeabird, PETREL_FLIGHT_MS, samplePetrelFlight } from "./GlidingSeabird";

afterEach(() => {
  vi.restoreAllMocks();
});

test("samplePetrelFlight alternates flap bursts and soaring glides", () => {
  const flapStart = samplePetrelFlight(0.05);
  expect(flapStart.frame).toBeGreaterThanOrEqual(0);
  expect(flapStart.frame).toBeLessThanOrEqual(4);

  const glideMid = samplePetrelFlight(0.4);
  expect(glideMid.frame).toBe(5);
  expect(glideMid.scaleY).toBeLessThan(1);

  const flapSecond = samplePetrelFlight(0.62);
  expect(flapSecond.frame).toBeLessThanOrEqual(4);

  const glideExit = samplePetrelFlight(0.9);
  expect(glideExit.frame).toBe(5);
});

test("GlidingSeabird animates the sprite and cancels on unmount", () => {
  let frameCb: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    frameCb = cb;
    return 42;
  });
  const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

  const { container, unmount } = render(<GlidingSeabird />);
  const sprite = container.querySelector(".petrel-sprite") as HTMLElement;
  expect(sprite).not.toBeNull();
  expect(frameCb).not.toBeNull();

  frameCb!(1000);
  frameCb!(1000 + PETREL_FLIGHT_MS * 0.4);
  expect(sprite.style.backgroundPosition).toBe("-580px 0px");
  expect(sprite.style.transform).toContain("translate3d(");

  unmount();
  expect(cancelSpy).toHaveBeenCalledWith(42);
});
