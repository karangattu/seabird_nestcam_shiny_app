import type { SpeciesItem } from "./annotation-data";
import { projectTime } from "./capture-time";

export type Batch = { camera_location: string; camera_unit: string; retrieval_date: string };
export type Marker = Batch & {
  id: string;
  start_filename: string;
  end_filename: string;
  sequence_start_time?: string | null;
  sequence_end_time?: string | null;
  created_at?: string | null;
};

export type ReviewFrame = {
  name: string;
  lastModified: number;
  captureTime?: string;
};

export type LatestResumeResult = {
  status: "jumped" | "at_end" | "not_in_chunk" | "none";
  targetIndex: number | null;
  latestFilename?: string;
  latestTime?: string;
  latestFrameIndex?: number;
};

export type EmptySequence = {
  startIndex: number;
  endIndex: number;
  startFilename: string;
  endFilename: string;
  count: number;
  startTime: string;
  endTime: string;
  isSingleImage: boolean;
};

export function batchKey(batch: Batch) {
  return JSON.stringify([batch.camera_location, batch.camera_unit, batch.retrieval_date]);
}

export function hasBatch(batch: Batch) {
  return !!batch.camera_location && !!batch.camera_unit && !!batch.retrieval_date;
}

export function sameBatch(a: Batch, b: Batch) {
  return (
    hasBatch(a) &&
    a.camera_location === b.camera_location &&
    a.camera_unit === b.camera_unit &&
    a.retrieval_date === b.retrieval_date
  );
}

// Duplicate filenames cannot reliably identify range endpoints.
export function indexFrames(names: string[]) {
  const positions = new Map<string, number>();
  names.forEach((name, i) => positions.set(name, positions.has(name) ? -1 : i));
  return positions;
}

export function coveredNames(names: string[], batch: Batch, rows: Iterable<Marker>) {
  const positions = indexFrames(names);
  const covered = new Set<string>();
  // Difference array keeps overlapping ranges linear in frames + annotations.
  const changes = new Int32Array(names.length + 1);
  for (const row of rows) {
    if (!sameBatch(batch, row)) continue;
    const start = positions.get(row.start_filename) ?? -1;
    const end = positions.get(row.end_filename) ?? -1;
    if (start < 0 || end < 0) {
      if (start >= 0) covered.add(names[start]);
      if (end >= 0) covered.add(names[end]);
      continue;
    }
    changes[Math.min(start, end)]++;
    changes[Math.max(start, end) + 1]--;
  }
  let depth = 0;
  names.forEach((name, i) => {
    depth += changes[i];
    if (depth > 0 && positions.get(name) === i) covered.add(name);
  });
  return covered;
}

export function parseReviewTimestampMs(value?: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
      ? `${trimmed.replace(/^(\d{4}):(\d{2}):(\d{2}) /, "$1-$2-$3T")}Z`
      : trimmed;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

type ResumeCandidate = {
  timestampMs: number | null;
  frameIndex: number;
  filename: string;
  timeLabel: string;
};

function isNewerCandidate(next: ResumeCandidate, current: ResumeCandidate | null): boolean {
  if (!current) return true;
  if (next.timestampMs !== null && current.timestampMs !== null) {
    if (next.timestampMs !== current.timestampMs) return next.timestampMs > current.timestampMs;
  } else if (next.timestampMs !== null) {
    return true;
  } else if (current.timestampMs !== null) {
    return false;
  }
  if (next.frameIndex !== current.frameIndex) return next.frameIndex > current.frameIndex;
  return next.filename.localeCompare(current.filename) > 0;
}

export function findLatestReviewedResume(
  images: readonly ReviewFrame[],
  batch: Batch,
  rows: Iterable<Marker>,
  zone = "UTC",
): LatestResumeResult {
  if (!hasBatch(batch)) {
    return { status: "none", targetIndex: null };
  }
  const positions = indexFrames(images.map((image) => image.name));
  let bestOverall: ResumeCandidate | null = null;
  let fallback: ResumeCandidate | null = null;

  for (const row of rows) {
    if (!sameBatch(batch, row)) continue;
    // An indexed start does not mean the end of a sequence has loaded yet.
    const filename = row.end_filename || row.start_filename;
    const frameIndex = positions.get(filename) ?? -1;
    const timeLabel = row.sequence_end_time || row.sequence_start_time || "";
    const timestampMs = parseReviewTimestampMs(timeLabel);
    const candidate: ResumeCandidate = { timestampMs, frameIndex, filename, timeLabel };
    if (timestampMs !== null) {
      if (isNewerCandidate(candidate, bestOverall)) bestOverall = candidate;
    } else {
      // File copy dates must not override known annotation capture times.
      if (frameIndex >= 0) candidate.timestampMs = parseReviewTimestampMs(projectTime(images[frameIndex].lastModified, zone));
      if (isNewerCandidate(candidate, fallback)) fallback = candidate;
    }
  }

  bestOverall ??= fallback;
  if (!bestOverall) {
    return { status: "none", targetIndex: null };
  }

  if (bestOverall.frameIndex < 0) {
    return {
      status: "not_in_chunk",
      targetIndex: null,
      latestFilename: bestOverall.filename,
      latestTime: bestOverall.timeLabel || undefined,
    };
  }

  if (bestOverall.frameIndex >= images.length - 1) {
    return {
      status: "at_end",
      targetIndex: images.length > 0 ? images.length - 1 : null,
      latestFilename: bestOverall.filename,
      latestTime: bestOverall.timeLabel || undefined,
      latestFrameIndex: bestOverall.frameIndex,
    };
  }

  return {
    status: "jumped",
    targetIndex: bestOverall.frameIndex + 1,
    latestFilename: bestOverall.filename,
    latestTime: bestOverall.timeLabel || undefined,
    latestFrameIndex: bestOverall.frameIndex,
  };
}

export function findNextUnreviewedIndex(unreviewedIndices: readonly number[], currentIndex: number): number | null {
  let lo = 0;
  let hi = unreviewedIndices.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (unreviewedIndices[mid] <= currentIndex) lo = mid + 1;
    else hi = mid;
  }
  return lo < unreviewedIndices.length ? unreviewedIndices[lo] : null;
}

export function findPrevUnreviewedIndex(unreviewedIndices: readonly number[], currentIndex: number): number | null {
  let lo = 0;
  let hi = unreviewedIndices.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (unreviewedIndices[mid] < currentIndex) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? unreviewedIndices[lo - 1] : null;
}

export function findNearestUnreviewedIndex(unreviewedIndices: readonly number[], currentIndex: number): number | null {
  if (!unreviewedIndices.length) return null;
  let lo = 0;
  let hi = unreviewedIndices.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (unreviewedIndices[mid] < currentIndex) lo = mid + 1;
    else hi = mid;
  }
  if (lo < unreviewedIndices.length) return unreviewedIndices[lo];
  return unreviewedIndices[unreviewedIndices.length - 1];
}

export function findNextUnreviewedAfterRange(
  images: readonly Pick<ReviewFrame, "name">[],
  reviewedNames: ReadonlySet<string>,
  startIndex: number,
  endIndex: number,
  options: { wrap: boolean },
): number | null {
  if (!images.length) return null;
  const minBound = Math.max(0, Math.min(startIndex, endIndex));
  const maxBound = Math.min(images.length - 1, Math.max(startIndex, endIndex));
  for (let i = maxBound + 1; i < images.length; i++) {
    if (!reviewedNames.has(images[i].name)) return i;
  }
  if (options.wrap) {
    for (let i = 0; i < minBound; i++) {
      if (!reviewedNames.has(images[i].name)) return i;
    }
    return null;
  }
  for (let i = minBound - 1; i >= 0; i--) {
    if (!reviewedNames.has(images[i].name)) return i;
  }
  return null;
}

export function groupUnreviewedEmptySequences(
  images: readonly ReviewFrame[],
  reviewedNames: ReadonlySet<string>,
  gapThresholdMinutes: number,
  zone: string,
): EmptySequence[] {
  const safeGapMinutes = Number.isFinite(gapThresholdMinutes) && gapThresholdMinutes >= 0 ? gapThresholdMinutes : 2;
  const gapThresholdMs = safeGapMinutes * 60_000;
  const sequences: EmptySequence[] = [];
  // EXIF camera times and projected file times share the same wall clock.
  const timeLabel = (index: number, ts: number) =>
    images[index].captureTime ?? (ts > 0 ? projectTime(ts, zone) : "");
  let current: {
    startIndex: number;
    endIndex: number;
    startTs: number;
    endTs: number;
  } | null = null;

  const flush = () => {
    if (!current) return;
    sequences.push({
      startIndex: current.startIndex,
      endIndex: current.endIndex,
      startFilename: images[current.startIndex].name,
      endFilename: images[current.endIndex].name,
      count: current.endIndex - current.startIndex + 1,
      startTime: timeLabel(current.startIndex, current.startTs),
      endTime: timeLabel(current.endIndex, current.endTs),
      isSingleImage: current.startIndex === current.endIndex,
    });
    current = null;
  };

  for (let i = 0; i < images.length; i++) {
    const image = images[i];
    if (reviewedNames.has(image.name)) {
      flush();
      continue;
    }
    const ts = image.captureTime !== undefined
      ? parseReviewTimestampMs(image.captureTime) ?? 0
      : image.lastModified > 0 && Number.isFinite(image.lastModified) ? image.lastModified : 0;
    if (!current) {
      current = { startIndex: i, endIndex: i, startTs: ts, endTs: ts };
      continue;
    }
    const elapsed = ts - current.endTs;
    if (!current.endTs || !ts || elapsed < 0 || elapsed > gapThresholdMs) {
      flush();
      current = { startIndex: i, endIndex: i, startTs: ts, endTs: ts };
      continue;
    }
    current.endIndex = i;
    current.endTs = ts;
  }
  flush();
  return sequences;
}

export function resolveEmptySpecies(species: readonly SpeciesItem[]): { category: string; speciesCode: string } {
  const byCode = species.find((item) => item.species_code.toUpperCase() === "EMPT");
  if (byCode) {
    return { category: byCode.category || "empty", speciesCode: byCode.species_code };
  }
  const byCategory = species.find((item) => item.category.toLowerCase() === "empty");
  if (byCategory) {
    return { category: byCategory.category, speciesCode: byCategory.species_code };
  }
  return { category: "empty", speciesCode: "EMPT" };
}
