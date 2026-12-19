import type { AnnotationDraft, LocalImage, ThumbnailFilter } from "./types";

export const SESSION_KEY = "nest-review-session-v1";
export const TARGET_SPECIES_KEY = "nest-target-species-v1";
export interface ReviewSession {
  folder: string;
  source: LocalImage["source"];
  current: number;
  name: string;
  total: number;
  indexed: number;
  signature: string;
  reviewed: number;
  start: number | null;
  end: number | null;
  manualStart: string | null;
  manualEnd: string | null;
  single: boolean;
  filter: ThumbnailFilter;
  draft: AnnotationDraft;
  template: string;
  targetSpecies?: string;
  editing: string | null;
  beforeEdit: AnnotationDraft | null;
}

export function readPreference<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}

// Check the ordered file selection without persisting filenames for every frame.
export function selectionSignature(images: Pick<LocalImage, "name" | "size" | "lastModified">[]) {
  let hash = 2166136261;
  for (const image of images) {
    const text = JSON.stringify([image.name, image.size, image.lastModified]);
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return hash.toString(16);
}
