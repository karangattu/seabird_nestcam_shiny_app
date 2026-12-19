import { useEffect, useState } from "react";
import type { LocalImage } from "@/components/workspace/types";

export const DEFAULT_ZONE = "Pacific/Honolulu";
export function cameraZone() {
  try {
    const value = localStorage.getItem("nest-zone");
    if (value && (value === "UTC" || Intl.supportedValuesOf("timeZone").includes(value))) return value;
  } catch {
    /* Storage may be unavailable. */
  }
  return DEFAULT_ZONE;
}
const formatters = new Map<string, Intl.DateTimeFormat>();
export function projectTime(ms: number, zone: string) {
  if (!ms || !Number.isFinite(ms)) return "";
  if (!formatters.has(zone))
    formatters.set(
      zone,
      new Intl.DateTimeFormat("sv-SE", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }),
    );
  return formatters.get(zone)!.format(ms);
}

type Tags = { DateTimeOriginal?: string; OffsetTimeOriginal?: string };
export function captureTime(tags: Tags | undefined, modified: number, zone: string) {
  const value = String(tags?.DateTimeOriginal ?? "")
    .trim()
    .replace(/^(\d{4}):(\d\d):(\d\d)/, "$1-$2-$3");
  const offset = String(tags?.OffsetTimeOriginal ?? "").trim();
  if (value && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) {
    const iso = value.replace(" ", "T");
    const ms = Date.parse(iso + (offset || "Z"));
    if (
      Number.isFinite(ms) &&
      Number.isFinite(Date.parse(iso + "Z")) &&
      new Date(iso + "Z").toISOString().startsWith(iso)
    ) {
      return { time: offset ? projectTime(ms, zone) : value, source: offset ? "EXIF" : "EXIF · camera clock" };
    }
  }
  return { time: projectTime(modified, zone), source: modified ? "File modified" : "Time unavailable" };
}

const cache = new WeakMap<LocalImage, Promise<Tags | undefined>>();
export async function parseMetadata(blob: Blob | Uint8Array): Promise<Tags | undefined> {
  const { parse } = await import("exifr");
  return parse(blob, { pick: ["DateTimeOriginal", "OffsetTimeOriginal"], reviveValues: false });
}

async function readTags(image: LocalImage): Promise<Tags | undefined> {
  try {
    const blob = image.file ?? (await (await fetch(image.url, { signal: AbortSignal.timeout(12000) })).blob());
    return await parseMetadata(blob);
  } catch {
    return undefined;
  }
}

function cachedTags(image: LocalImage) {
  if (!cache.has(image)) cache.set(image, readTags(image));
  return cache.get(image)!;
}

// Bound simultaneous file reads on network shares. Stop queuing work on cancel.
export async function readSequenceTimes(
  images: readonly LocalImage[],
  zone: string,
  signal: AbortSignal,
  onProgress: (count: number) => void,
) {
  let cursor = 0;
  let done = 0;
  let fallbackCount = 0;
  const frames = new Array<{name: string; lastModified: number; captureTime: string}>(images.length);
  async function worker() {
    while (!signal.aborted && cursor < images.length) {
      const index = cursor++;
      const image = images[index];
      const tags = await cachedTags(image);
      if (signal.aborted) return;
      const { time, source } = captureTime(tags, image.lastModified, zone);
      if (!source.startsWith("EXIF")) fallbackCount++;
      frames[index] = { name: image.name, lastModified: image.lastModified, captureTime: time };
      if (++done % 50 === 0 || done === images.length) onProgress(done);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return { frames, fallbackCount };
}

export function useCapture(image: LocalImage | undefined, zone: string) {
  const [result, setResult] = useState<{ image: LocalImage; tags?: Tags }>();
  useEffect(() => {
    if (!image) return;
    let active = true;
    void cachedTags(image).then((tags) => {
      if (active) setResult({ image, tags });
    });
    return () => {
      active = false;
    };
  }, [image]);
  const pending = !!image && result?.image !== image;
  return { pending, ...captureTime(!image || pending ? undefined : result?.tags, image?.lastModified ?? 0, zone) };
}

export function timeWarning(start: string, end: string) {
  if (!start || !end) return "";
  const elapsed = Date.parse(end.replace(" ", "T") + "Z") - Date.parse(start.replace(" ", "T") + "Z");
  if (elapsed < 0) return "End time is earlier than start. Check the camera clock.";
  if (elapsed > 3600000) return "Sequence spans more than an hour. Check the marked frames.";
  return "";
}
