"use client";

import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  CircleStop,
  Download,
  ImageIcon,
  Maximize,
  MonitorDown,
  Pencil,
  RefreshCw,
  Server,
  Settings,
  Trash2,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fetchChoiceTable, type ChoiceTable } from "@/lib/choices";
import { fetchReviewedMarkers } from "@/lib/annotation-queries";
import { CHOICE_TABLES, subscribeToDatabaseChanges } from "@/lib/realtime";
import { logAuditEvent } from "@/lib/audit-logger";
import {
  ANNOTATION_COLUMNS,
  buildSpeciesCodeMap,
  formatCategoryLabel,
  formatSpeciesLabel,
  type AnnotationRecord,
  type DynamicChoices,
  fallbackChoices,
} from "@/lib/annotation-data";
import { AppLogo } from "@/components/AppLogo";
import { NasFolderPicker } from "@/components/NasFolderPicker";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";

type LocalImage = {
  id: string;
  name: string;
  url: string;
  size: number;
  captureTime: string;
  lastModified: number;
  source: "local" | "synology";
  path?: string;
  thumbnailUrl?: string;
};

type AnnotationDraft = {
  cameraLocation: string;
  cameraUnit: string;
  retrievalDate: string;
  category: string;
  species: string;
  age: string;
  banded: string;
  behavior: string;
  quality: string;
  reviewerName: string;
  notes: string;
};

type SyncStatus = "idle" | "syncing" | "success" | "error";

type SynologyListResponse = {
  configured: boolean;
  missing?: string[];
  defaultFolder?: string;
  images: Array<{
    name: string;
    path: string;
    size: number;
    captureTime: string;
    url: string;
    thumbnailUrl?: string;
  }>;
  message?: string;
};

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const DRAFT_STORAGE_KEY = "seabird-nestcam-draft-v1";
const ANNOTATIONS_STORAGE_KEY = "seabird-nestcam-annotations-v1";
const THUMBNAIL_WINDOW_SIZE = 48;
const PREFERRED_CATEGORY_ORDER = ["seabird", "native_bird", "predator"];

function todayInputValue() {
  return new Date().toISOString().slice(0, 10);
}

function createDefaultDraft(): AnnotationDraft {
  return {
    cameraLocation: "",
    cameraUnit: "",
    retrievalDate: todayInputValue(),
    category: "seabird",
    species: "",
    age: "",
    banded: "",
    behavior: "",
    quality: "",
    reviewerName: "",
    notes: "",
  };
}

function normalizeDraft(raw: unknown): AnnotationDraft {
  const defaults = createDefaultDraft();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;
  const rawCategory = String(obj.category ?? obj.type ?? defaults.category);
  return {
    cameraLocation: String(obj.cameraLocation ?? obj.site ?? ""),
    cameraUnit: String(obj.cameraUnit ?? obj.camera ?? ""),
    retrievalDate: String(obj.retrievalDate ?? defaults.retrievalDate),
    category: rawCategory ? rawCategory.toLowerCase() : defaults.category,
    species: String(obj.species ?? ""),
    age: String(obj.age ?? ""),
    banded: String(obj.banded ?? ""),
    behavior: String(obj.behavior ?? ""),
    quality: String(obj.quality ?? ""),
    reviewerName: String(obj.reviewerName ?? ""),
    notes: String(obj.notes ?? ""),
  };
}

function normalizeAnnotationRecord(raw: unknown): AnnotationRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  return {
    "Start Filename": String(obj["Start Filename"] ?? ""),
    "End Filename": String(obj["End Filename"] ?? ""),
    "Camera Location": String(obj["Camera Location"] ?? obj.Site ?? ""),
    "Camera Unit": String(obj["Camera Unit"] ?? obj.Camera ?? ""),
    "Retrieval Date": String(obj["Retrieval Date"] ?? ""),
    Category: String(obj.Category ?? obj.Type ?? ""),
    Species: String(obj.Species ?? ""),
    Age: String(obj.Age ?? ""),
    Banded: String(obj.Banded ?? ""),
    Behavior: String(obj.Behavior ?? ""),
    Quality: String(obj.Quality ?? ""),
    "Sequence Start Time": String(obj["Sequence Start Time"] ?? ""),
    "Sequence End Time": String(obj["Sequence End Time"] ?? ""),
    "Is Single Image": String(obj["Is Single Image"] ?? "false"),
    "Reviewer Name": String(obj["Reviewer Name"] ?? ""),
    Notes: String(obj.Notes ?? ""),
  };
}

function readStoredDraft(): AnnotationDraft {
  if (typeof window === "undefined") return createDefaultDraft();
  try {
    const storedValue = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    return storedValue ? normalizeDraft(JSON.parse(storedValue)) : createDefaultDraft();
  } catch {
    return createDefaultDraft();
  }
}

function readStoredAnnotations(): AnnotationRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const storedValue = window.localStorage.getItem(ANNOTATIONS_STORAGE_KEY);
    if (!storedValue) return [];
    const parsed = JSON.parse(storedValue);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeAnnotationRecord)
      .filter((item): item is AnnotationRecord => item !== null);
  } catch {
    return [];
  }
}

function writeStoredJson(key: string, value: unknown) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(key, JSON.stringify(value));
}

function padDatePart(value: number) {
  return String(value).padStart(2, "0");
}

function formatDateTime(timestamp: number) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(
    date.getDate(),
  )} ${padDatePart(date.getHours())}:${padDatePart(date.getMinutes())}:${padDatePart(
    date.getSeconds(),
  )}`;
}

function isImageFile(file: File) {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name);
}

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

function csvEscape(value: string) {
  if (!/[",\n]/.test(value)) {
    return value;
  }

  return `"${value.replace(/"/g, '""')}"`;
}

function makeCsv(records: AnnotationRecord[]) {
  const header = ANNOTATION_COLUMNS.join(",");
  const rows = records.map((record) =>
    ANNOTATION_COLUMNS.map((column) => csvEscape(record[column] ?? "")).join(","),
  );
  return [header, ...rows].join("\n");
}

function compactFileName(fileName: string, maxLength = 36) {
  if (fileName.length <= maxLength) {
    return fileName;
  }

  const extensionIndex = fileName.lastIndexOf(".");
  const extension = extensionIndex > 0 ? fileName.slice(extensionIndex) : "";
  const baseName = extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName;
  const availableLength = Math.max(0, maxLength - extension.length - 3);
  return `${baseName.slice(0, availableLength)}...${extension}`;
}

function getMissingFields(draft: AnnotationDraft) {
  const requiredFields: Array<[string, string]> = [
    ["Camera Location", draft.cameraLocation],
    ["Camera Unit", draft.cameraUnit],
    ["Retrieval Date", draft.retrievalDate],
    ["Reviewer Name", draft.reviewerName],
  ];

  if (!draft.quality.trim()) {
    requiredFields.push(["Species", draft.species], ["Behavior", draft.behavior]);
  }

  return requiredFields
    .filter(([, fieldValue]) => !fieldValue.trim())
    .map(([fieldName]) => fieldName);
}

function recordToDraft(record: AnnotationRecord): AnnotationDraft {
  return {
    cameraLocation: record["Camera Location"],
    cameraUnit: record["Camera Unit"],
    retrievalDate: record["Retrieval Date"],
    category: record.Category && record.Category !== "quality" ? record.Category : "seabird",
    species: record.Species,
    age: record.Age,
    banded: record.Banded,
    behavior: record.Behavior,
    quality: record.Quality,
    reviewerName: record["Reviewer Name"],
    notes: record.Notes,
  };
}

export function AnnotationWorkspace({ onOpenDashboard }: { onOpenDashboard?: () => void }) {
  const [images, setImages] = useState<LocalImage[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [markedStartIndex, setMarkedStartIndex] = useState<number | null>(null);
  const [markedEndIndex, setMarkedEndIndex] = useState<number | null>(null);
  const [sequenceStartTime, setSequenceStartTime] = useState("");
  const [sequenceEndTime, setSequenceEndTime] = useState("");
  const [isSingleImage, setIsSingleImage] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [draft, setDraft] = useState<AnnotationDraft>(() => readStoredDraft());
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>(() => readStoredAnnotations());
  const [dbAnnotations, setDbAnnotations] = useState<Array<Pick<AnnotationRecord, "Start Filename" | "End Filename">>>([]);

  const reviewedNames = useMemo(() => {
    const names = new Set<string>();
    const imageIndexMap = new Map<string, number>();
    for (let i = 0; i < images.length; i++) {
      imageIndexMap.set(images[i].name, i);
    }

    const processAnnotation = (anno: Pick<AnnotationRecord, "Start Filename" | "End Filename">) => {
      const startIndex = imageIndexMap.get(anno["Start Filename"]);
      const endIndex = imageIndexMap.get(anno["End Filename"]);
      if (startIndex !== undefined && endIndex !== undefined) {
        const rangeStart = Math.min(startIndex, endIndex);
        const rangeEnd = Math.max(startIndex, endIndex);
        for (let i = rangeStart; i <= rangeEnd; i++) {
          if (images[i]) {
            names.add(images[i].name);
          }
        }
      } else {
        names.add(anno["Start Filename"]);
        names.add(anno["End Filename"]);
      }
    };

    for (const anno of annotations) {
      processAnnotation(anno);
    }

    for (const anno of dbAnnotations) {
      processAnnotation(anno);
    }

    return names;
  }, [images, annotations, dbAnnotations]);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [editingAnnotationIndex, setEditingAnnotationIndex] = useState<number | null>(null);
  const [synologyFolder, setSynologyFolder] = useState("");
  const [synologyLimit, setSynologyLimit] = useState(300);
  const [isLoadingSynology, setIsLoadingSynology] = useState(false);
  const [choices, setChoices] = useState<DynamicChoices>(fallbackChoices);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    let isMounted = true;
    const requests: Record<string, number> = {};
    async function loadDynamicChoices(tables: readonly string[] = CHOICE_TABLES) {
      await Promise.all(
        tables.map(async (table) => {
          const request = (requests[table] ?? 0) + 1;
          requests[table] = request;
          try {
            const patch = await fetchChoiceTable(table as ChoiceTable);
            if (isMounted && requests[table] === request) setChoices((prev) => ({ ...prev, ...patch }));
          } catch (err) {
            console.error("Could not load shared choices:", err);
          }
        }),
      );
    }
    void loadDynamicChoices();
    const unsubscribe = subscribeToDatabaseChanges("workspace-choices-realtime", CHOICE_TABLES, (tables) => {
      void loadDynamicChoices(tables);
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    let latestRequest = 0;
    async function loadDbAnnotations() {
      const request = ++latestRequest;
      try {
        const data = await fetchReviewedMarkers();
        if (data && isMounted && request === latestRequest) {
          setDbAnnotations(data.map((row) => ({ "Start Filename": row.start_filename, "End Filename": row.end_filename })));
        }
      } catch (err) {
        console.error("Failed to load annotations from database:", err);
      }
    }

    loadDbAnnotations();

    const unsubscribe = subscribeToDatabaseChanges("annotations-realtime", ["annotations"], () => {
      void loadDbAnnotations();
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const currentImage = images[currentIndex] ?? null;

  const speciesByCode = useMemo(() => buildSpeciesCodeMap(choices.species), [choices.species]);

  const templateByLabel = useMemo(() => {
    const map = new Map<string, (typeof choices.templates)[number]>();
    for (const template of choices.templates) {
      map.set(template.label, template);
    }
    return map;
  }, [choices.templates]);

  const categories = useMemo(() => {
    const present = new Set<string>();
    for (const s of choices.species) {
      if (s.category) present.add(s.category);
    }
    if (present.size === 0) return PREFERRED_CATEGORY_ORDER;
    const ordered = PREFERRED_CATEGORY_ORDER.filter((cat) => present.has(cat));
    const extra = Array.from(present)
      .filter((cat) => !PREFERRED_CATEGORY_ORDER.includes(cat))
      .sort();
    return [...ordered, ...extra];
  }, [choices.species]);

  useEffect(() => {
    if (categories.length > 0 && !categories.includes(draft.category)) {
      setDraft((prev) => ({ ...prev, category: categories[0] }));
    }
  }, [categories, draft.category]);

  const speciesChoices = useMemo(() => {
    return choices.species.filter((s) => !draft.category || s.category === draft.category);
  }, [choices.species, draft.category]);

  const missingFields = useMemo(() => getMissingFields(draft), [draft]);
  const hasMarkedRange = markedStartIndex !== null && markedEndIndex !== null;
  const canSave = images.length > 0 && hasMarkedRange && missingFields.length === 0;
  const editingAnnotation = editingAnnotationIndex === null ? null : annotations[editingAnnotationIndex];
  const canSubmitAnnotation = editingAnnotation ? missingFields.length === 0 : canSave;

  useEffect(() => {
    const next = images[currentIndex + 1];
    if (next?.source === "synology") {
      const preload = new Image();
      preload.src = next.url;
    }
  }, [images, currentIndex]);

  const visibleImages = useMemo(() => {
    const halfWindow = Math.floor(THUMBNAIL_WINDOW_SIZE / 2);
    const firstIndex = Math.max(0, currentIndex - halfWindow);
    const lastIndex = Math.min(images.length, firstIndex + THUMBNAIL_WINDOW_SIZE);
    const adjustedFirstIndex = Math.max(0, lastIndex - THUMBNAIL_WINDOW_SIZE);

    return images.slice(adjustedFirstIndex, lastIndex).map((image, offset) => ({
      image,
      imageIndex: adjustedFirstIndex + offset,
    }));
  }, [currentIndex, images]);

  const selectedRangeLabel = useMemo(() => {
    if (markedStartIndex === null || markedEndIndex === null) {
      if (editingAnnotation) {
        return `${compactFileName(editingAnnotation["Start Filename"])} to ${compactFileName(
          editingAnnotation["End Filename"],
        )}`;
      }
      return "No range selected";
    }

    if (markedStartIndex === markedEndIndex) {
      return compactFileName(images[markedStartIndex]?.name ?? "Single image");
    }

    return `${compactFileName(images[markedStartIndex]?.name ?? "Start")} to ${compactFileName(
      images[markedEndIndex]?.name ?? "End",
    )}`;
  }, [editingAnnotation, images, markedEndIndex, markedStartIndex]);

  const recentAnnotations = useMemo(
    () => annotations.map((annotation, annotationIndex) => ({ annotation, annotationIndex })).slice(-8).reverse(),
    [annotations],
  );

  const clearObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
    objectUrlsRef.current = [];
  }, []);

  const resetMarks = useCallback(() => {
    setMarkedStartIndex(null);
    setMarkedEndIndex(null);
    setSequenceStartTime("");
    setSequenceEndTime("");
    setIsSingleImage(false);
  }, []);

  const replaceImages = useCallback(
    (files: File[]) => {
      clearObjectUrls();
      const nextImages = files
        .filter(isImageFile)
        .sort((firstFile, secondFile) => firstFile.name.localeCompare(secondFile.name))
        .map((file, fileIndex) => {
          const objectUrl = URL.createObjectURL(file);
          objectUrlsRef.current.push(objectUrl);
          return {
            id: `${file.name}-${file.size}-${file.lastModified}-${fileIndex}`,
            name: file.name,
            url: objectUrl,
            size: file.size,
            captureTime: formatDateTime(file.lastModified),
            lastModified: file.lastModified,
            source: "local" as const,
          };
        });

      setImages(nextImages);
      setCurrentIndex(0);
      resetMarks();
    },
    [clearObjectUrls, resetMarks],
  );

  const goToPreviousImage = useCallback(() => {
    setCurrentIndex((previousIndex) => Math.max(0, previousIndex - 1));
  }, []);

  const goToNextImage = useCallback(() => {
    setCurrentIndex((previousIndex) => Math.min(images.length - 1, previousIndex + 1));
  }, [images.length]);

  const markStart = useCallback(() => {
    if (!currentImage || isSingleImage) {
      return;
    }

    setMarkedStartIndex((previousIndex) => {
      if (previousIndex === currentIndex) {
        setSequenceStartTime("");
        return null;
      }

      setSequenceStartTime(currentImage.captureTime);
      return currentIndex;
    });
  }, [currentImage, currentIndex, isSingleImage]);

  const markEnd = useCallback(() => {
    if (!currentImage || isSingleImage) {
      return;
    }

    setMarkedEndIndex((previousIndex) => {
      if (previousIndex === currentIndex) {
        setSequenceEndTime("");
        return null;
      }

      setSequenceEndTime(currentImage.captureTime);
      return currentIndex;
    });
  }, [currentImage, currentIndex, isSingleImage]);

  const toggleSingleImage = useCallback(() => {
    if (!currentImage) {
      return;
    }

    setIsSingleImage((previousValue) => {
      const nextValue = !previousValue;
      if (nextValue) {
        setMarkedStartIndex(currentIndex);
        setMarkedEndIndex(currentIndex);
        setSequenceStartTime(currentImage.captureTime);
        setSequenceEndTime(currentImage.captureTime);
      } else {
        resetMarks();
      }
      return nextValue;
    });
  }, [currentImage, currentIndex, resetMarks]);

  const handleFilesSelected = useCallback(
    (fileList: FileList | File[]) => {
      replaceImages(Array.from(fileList));
    },
    [replaceImages],
  );

  const loadSynologyImages = useCallback(async () => {
    setIsLoadingSynology(true);
    setSyncStatus("syncing");
    setSyncMessage("Loading images from Synology...");

    try {
      const params = new URLSearchParams({
        folder: synologyFolder,
        limit: String(synologyLimit),
      });
      const response = await fetch(`/api/synology/list?${params.toString()}`);
      const result = (await response.json()) as SynologyListResponse;

      if (!response.ok) {
        throw new Error(result.message ?? "Could not load images from Synology.");
      }
      if (!result.configured) {
        throw new Error(
          result.missing?.length
            ? `Missing Synology settings: ${result.missing.join(", ")}`
            : "Synology is not configured on the server.",
        );
      }

      clearObjectUrls();
      setImages(
        result.images.map((image, imageIndex) => ({
          id: `synology-${image.path}-${imageIndex}`,
          name: image.name,
          url: image.url,
          thumbnailUrl: image.thumbnailUrl,
          size: image.size,
          captureTime: image.captureTime,
          lastModified: 0,
          source: "synology" as const,
          path: image.path,
        })),
      );
      setCurrentIndex(0);
      resetMarks();
      if (!synologyFolder && result.defaultFolder) {
        setSynologyFolder(result.defaultFolder);
      }
      setSyncStatus("success");
      setSyncMessage(`Loaded ${result.images.length} Synology images.`);
    } catch (error) {
      setSyncStatus("error");
      setSyncMessage(error instanceof Error ? error.message : "Could not load Synology images.");
    } finally {
      setIsLoadingSynology(false);
    }
  }, [clearObjectUrls, resetMarks, synologyFolder, synologyLimit]);

  const updateDraft = useCallback((patch: Partial<AnnotationDraft>) => {
    setDraft((previousDraft) => ({ ...previousDraft, ...patch }));
  }, []);

  const handleCategoryChange = useCallback(
    (category: string) => {
      setDraft((prev) => {
        const currentSpecies = speciesByCode.get(prev.species);
        const keepSpecies = currentSpecies && currentSpecies.category === category;
        return {
          ...prev,
          category,
          species: keepSpecies ? prev.species : "",
        };
      });
    },
    [speciesByCode],
  );

  const handleTemplateChange = useCallback(
    (templateLabel: string) => {
      setSelectedTemplate(templateLabel);
      const template = templateByLabel.get(templateLabel);
      if (!template) {
        return;
      }

      const matchedSpecies = speciesByCode.get(template.species);
      setDraft((prev) => ({
        ...prev,
        category: matchedSpecies?.category || prev.category,
        species: template.species,
        age: template.age,
        banded: template.banded,
        behavior: template.behavior,
      }));
    },
    [speciesByCode, templateByLabel],
  );

  const saveAnnotation = useCallback(() => {
    const currentEditingRecord = editingAnnotationIndex === null ? null : annotations[editingAnnotationIndex];
    const requiresMarkedImages = !currentEditingRecord;

    if (
      !canSubmitAnnotation ||
      (requiresMarkedImages && (markedStartIndex === null || markedEndIndex === null))
    ) {
      setSyncStatus("error");
      setSyncMessage(
        missingFields.length
          ? `Missing: ${missingFields.join(", ")}`
          : "Mark a start and end image before saving.",
      );
      return;
    }

    if (
      !isSingleImage &&
      markedStartIndex !== null &&
      markedEndIndex !== null &&
      markedEndIndex < markedStartIndex
    ) {
      setSyncStatus("error");
      setSyncMessage("End image cannot be before the start image.");
      return;
    }

    const startImage = markedStartIndex === null ? null : images[markedStartIndex];
    const endImage = markedEndIndex === null ? null : images[markedEndIndex];
    const startFilename = startImage?.name ?? currentEditingRecord?.["Start Filename"] ?? "";
    const endFilename = endImage?.name ?? currentEditingRecord?.["End Filename"] ?? "";

    if (!startFilename || !endFilename) {
      setSyncStatus("error");
      setSyncMessage("Mark a start and end image before saving.");
      return;
    }

    const effectiveCategory = draft.species
      ? draft.category
      : draft.quality
        ? "quality"
        : draft.category || "quality";

    const record: AnnotationRecord = {
      "Start Filename": startFilename,
      "End Filename": endFilename,
      "Camera Location": draft.cameraLocation,
      "Camera Unit": draft.cameraUnit,
      "Retrieval Date": draft.retrievalDate,
      Category: effectiveCategory,
      Species: draft.species,
      Age: draft.age,
      Banded: draft.banded,
      Behavior: draft.behavior,
      Quality: draft.quality,
      "Sequence Start Time": sequenceStartTime || currentEditingRecord?.["Sequence Start Time"] || "",
      "Sequence End Time": sequenceEndTime || currentEditingRecord?.["Sequence End Time"] || "",
      "Is Single Image": String(isSingleImage),
      "Reviewer Name": draft.reviewerName,
      Notes: draft.notes,
    };

    setAnnotations((previousAnnotations) => {
      if (editingAnnotationIndex === null) {
        return [...previousAnnotations, record];
      }

      return previousAnnotations.map((annotation, annotationIndex) =>
        annotationIndex === editingAnnotationIndex ? record : annotation,
      );
    });
    setSyncStatus("success");
    setSyncMessage(editingAnnotationIndex === null ? "Annotation saved locally." : "Annotation updated locally.");
    setEditingAnnotationIndex(null);
    setSelectedTemplate("");
    updateDraft({ notes: "", quality: "" });
    resetMarks();
    if (markedEndIndex !== null && images.length) {
      setCurrentIndex((previousIndex) => Math.min(images.length - 1, markedEndIndex + 1 || previousIndex));
    }
  }, [
    annotations,
    canSubmitAnnotation,
    draft,
    editingAnnotationIndex,
    images,
    isSingleImage,
    markedEndIndex,
    markedStartIndex,
    missingFields,
    resetMarks,
    sequenceEndTime,
    sequenceStartTime,
    updateDraft,
  ]);

  const beginEditAnnotation = useCallback(
    (annotation: AnnotationRecord, annotationIndex: number) => {
      setEditingAnnotationIndex(annotationIndex);
      setSelectedTemplate("");
      setDraft(recordToDraft(annotation));
      setSequenceStartTime(annotation["Sequence Start Time"]);
      setSequenceEndTime(annotation["Sequence End Time"]);
      setIsSingleImage(annotation["Is Single Image"] === "true");

      const startIndex = images.findIndex((image) => image.name === annotation["Start Filename"]);
      const endIndex = images.findIndex((image) => image.name === annotation["End Filename"]);
      setMarkedStartIndex(startIndex >= 0 ? startIndex : null);
      setMarkedEndIndex(endIndex >= 0 ? endIndex : null);
      if (startIndex >= 0) {
        setCurrentIndex(startIndex);
      }
      setSyncStatus("idle");
      setSyncMessage("Editing local annotation.");
    },
    [images],
  );

  const cancelEditAnnotation = useCallback(() => {
    setEditingAnnotationIndex(null);
    setSelectedTemplate("");
    updateDraft({ notes: "", quality: "" });
    resetMarks();
    setSyncStatus("idle");
    setSyncMessage("Edit cancelled.");
  }, [resetMarks, updateDraft]);

  const deleteAnnotation = useCallback(
    (annotationIndex: number) => {
      setAnnotations((previousAnnotations) =>
        previousAnnotations.filter((_, candidateIndex) => candidateIndex !== annotationIndex),
      );
      if (editingAnnotationIndex === annotationIndex) {
        setEditingAnnotationIndex(null);
        resetMarks();
      }
      setSyncStatus("success");
      setSyncMessage("Annotation removed locally.");
    },
    [editingAnnotationIndex, resetMarks],
  );

  const undoLastAnnotation = useCallback(() => {
    if (!annotations.length) {
      return;
    }
    deleteAnnotation(annotations.length - 1);
  }, [annotations.length, deleteAnnotation]);

  const syncAnnotations = useCallback(async () => {
    if (!annotations.length) {
      return;
    }

    setSyncStatus("syncing");
    setSyncMessage("Syncing annotations to Supabase...");

    try {
      const recordsToInsert = annotations.map((anno) => ({
        start_filename: anno["Start Filename"],
        end_filename: anno["End Filename"],
        camera_location: anno["Camera Location"],
        camera_unit: anno["Camera Unit"],
        retrieval_date: anno["Retrieval Date"],
        category: anno.Category,
        species: anno.Species,
        age: anno.Age,
        banded: anno.Banded,
        behavior: anno.Behavior,
        quality: anno.Quality || null,
        sequence_start_time: anno["Sequence Start Time"] || null,
        sequence_end_time: anno["Sequence End Time"] || null,
        is_single_image: anno["Is Single Image"],
        reviewer_name: anno["Reviewer Name"],
        notes: anno.Notes || null,
      }));

      const { error } = await supabase.from("annotations").insert(recordsToInsert);
      if (error) {
        throw error;
      }

      await logAuditEvent({
        table_name: "annotations",
        action: "CREATE",
        user_name: draft.reviewerName || recordsToInsert[0]?.reviewer_name || "Unknown",
        new_data: { count: recordsToInsert.length, sample: recordsToInsert[0] },
        summary: `Synced ${recordsToInsert.length} annotation(s) for location ${draft.cameraLocation || recordsToInsert[0]?.camera_location || "Unknown"}`,
      });

      setAnnotations([]);
      setEditingAnnotationIndex(null);
      setSyncStatus("success");
      setSyncMessage(`Successfully synced ${annotations.length} rows to Supabase.`);
    } catch (error) {
      setSyncStatus("error");
      setSyncMessage(error instanceof Error ? error.message : "Supabase sync failed.");
    }
  }, [annotations, draft.cameraLocation, draft.reviewerName]);

  const resetForm = useCallback(() => {
    resetMarks();
    setSelectedTemplate("");
    updateDraft({
      species: "",
      age: "",
      banded: "",
      behavior: "",
      quality: "",
      notes: "",
    });
    setEditingAnnotationIndex(null);
    setSyncStatus("idle");
    setSyncMessage("Form fields cleared.");
  }, [resetMarks, updateDraft]);

  const exportLocalCsv = useCallback(() => {
    if (!annotations.length) {
      return;
    }

    const blob = new Blob([makeCsv(annotations)], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = objectUrl;
    downloadLink.download = `seabird-annotations-${todayInputValue()}.csv`;
    downloadLink.click();
    URL.revokeObjectURL(objectUrl);
  }, [annotations]);

  const clearLocalSession = useCallback(() => {
    const confirmed = window.confirm("Clear local images, marks, and unsynced annotations?");
    if (!confirmed) {
      return;
    }

    clearObjectUrls();
    setImages([]);
    setCurrentIndex(0);
    setAnnotations([]);
    setEditingAnnotationIndex(null);
    setSelectedTemplate("");
    setDraft(createDefaultDraft());
    resetMarks();
    setSyncStatus("idle");
    setSyncMessage("");
  }, [clearObjectUrls, resetMarks]);

  const installApp = useCallback(async () => {
    if (!installPrompt) {
      return;
    }

    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  useEffect(() => {
    writeStoredJson(DRAFT_STORAGE_KEY, draft);
  }, [draft]);

  useEffect(() => {
    writeStoredJson(ANNOTATIONS_STORAGE_KEY, annotations);
  }, [annotations]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  }, []);

  useEffect(() => clearObjectUrls, [clearObjectUrls]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) {
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goToPreviousImage();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goToNextImage();
      } else if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        markStart();
      } else if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        markEnd();
      } else if (event.key.toLowerCase() === "i") {
        event.preventDefault();
        toggleSingleImage();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goToNextImage, goToPreviousImage, markEnd, markStart, toggleSingleImage]);

  return (
    <>
      <ServiceWorkerRegistration />
      <div className="app-shell">
        <header className="topbar">
          <div className="brand-lockup">
            <div className="brand-mark">
              <AppLogo />
            </div>
            <div>
              <h1>Seabird NestCam</h1>
              <p>Annotation workspace</p>
            </div>
          </div>
          <div className="topbar-actions">
            {onOpenDashboard ? (
              <button className="button button-ghost" type="button" onClick={onOpenDashboard} title="Manage settings and dropdowns">
                <Settings size={20} aria-hidden="true" />
                Manage App
              </button>
            ) : null}
            {installPrompt ? (
              <button className="button button-ghost" type="button" onClick={installApp}>
                <MonitorDown size={20} aria-hidden="true" />
                Install
              </button>
            ) : null}
            <button
              className="button button-secondary"
              type="button"
              onClick={exportLocalCsv}
              disabled={!annotations.length}
            >
              <Download size={20} aria-hidden="true" />
              CSV
            </button>
            <button
              className="button button-primary"
              type="button"
              onClick={syncAnnotations}
              disabled={!annotations.length || syncStatus === "syncing"}
            >
              <RefreshCw size={20} aria-hidden="true" />
              {syncStatus === "syncing" ? "Syncing" : "Sync"}
            </button>
          </div>
        </header>

        <main className="workspace-grid">
          <section className="image-column" aria-label="Image review workspace">
            <div className="status-grid" aria-label="Session status">
              <div className="stat-tile">
                <Camera size={20} aria-hidden="true" />
                <span>Images</span>
                <strong>{images.length}</strong>
              </div>
              <div className="stat-tile">
                <CirclePlay size={20} aria-hidden="true" />
                <span>Current</span>
                <strong>{images.length ? `${currentIndex + 1}/${images.length}` : "0/0"}</strong>
              </div>
              <div className="stat-tile">
                <Check size={20} aria-hidden="true" />
                <span>Saved</span>
                <strong>{annotations.length}</strong>
              </div>
              <div className="stat-tile">
                <Server size={20} aria-hidden="true" />
                <span>Database</span>
                <strong>Supabase</strong>
              </div>
            </div>

            <label
              className="file-drop"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                handleFilesSelected(event.dataTransfer.files);
              }}
            >
              <input
                className="file-input"
                type="file"
                accept="image/*"
                multiple
                onChange={(event) => {
                  if (event.currentTarget.files) {
                    handleFilesSelected(event.currentTarget.files);
                    event.currentTarget.value = "";
                  }
                }}
              />
              <Camera size={26} aria-hidden="true" />
              <span className="file-drop-title">Add nest camera images</span>
              <span className="file-drop-meta">
                {images.length ? `${images.length} files loaded` : "JPG, PNG, or WebP"}
              </span>
            </label>

            <div className="source-panel" aria-label="Synology NAS image source">
              <div className="source-panel-title">
                <Server size={20} aria-hidden="true" />
                <span>Synology NAS</span>
              </div>
              <div className="nas-folder-source">
                <label>
                  Folder path
                  <input
                    value={synologyFolder}
                    onChange={(event) => setSynologyFolder(event.currentTarget.value)}
                    placeholder="Use the saved starting folder"
                  />
                </label>
                <NasFolderPicker value={synologyFolder} onChange={setSynologyFolder} disabled={isLoadingSynology} />
              </div>
              <label>
                Max images
                <input
                  min={1}
                  max={2000}
                  type="number"
                  value={synologyLimit}
                  onChange={(event) => setSynologyLimit(Number(event.currentTarget.value) || 300)}
                />
              </label>
              <button
                className="button button-ghost"
                type="button"
                onClick={loadSynologyImages}
                disabled={isLoadingSynology}
              >
                <Server size={20} aria-hidden="true" />
                {isLoadingSynology ? "Loading" : "Load NAS images"}
              </button>
            </div>

            <div className="viewer-panel">
              <div className="viewer-toolbar">
                <button
                  className="icon-button"
                  type="button"
                  onClick={goToPreviousImage}
                  disabled={currentIndex === 0}
                  title="Previous image"
                  aria-label="Previous image"
                >
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
                <div className="file-readout">
                  <strong>{currentImage ? compactFileName(currentImage.name, 54) : "No image selected"}</strong>
                  <span>{currentImage?.captureTime || "Load images to begin"}</span>
                </div>
                <button
                  className="icon-button"
                  type="button"
                  onClick={goToNextImage}
                  disabled={!images.length || currentIndex >= images.length - 1}
                  title="Next image"
                  aria-label="Next image"
                >
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
              </div>

              <div className="image-stage">
                {currentImage ? (
                  <img
                    className="viewer-image viewer-image--contain"
                    src={currentImage.url}
                    alt={currentImage.name}
                    decoding="async"
                    onDoubleClick={() => setIsFullscreen(true)}
                  />
                ) : (
                  <div className="empty-state">
                    <AppLogo size={160} />
                    <strong>Ready for review</strong>
                    <span>Local files stay in the browser until synced.</span>
                  </div>
                )}
                {currentImage ? (
                  <button
                    className="stage-expand"
                    type="button"
                    onClick={() => setIsFullscreen(true)}
                    title="Expand image"
                    aria-label="Expand image"
                  >
                    <Maximize size={20} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="marking-bar" aria-label="Sequence markings">
                <button
                  className={`mark-button ${markedStartIndex === currentIndex ? "active start" : ""}`}
                  type="button"
                  onClick={markStart}
                  disabled={!currentImage || isSingleImage}
                  title="Mark sequence start"
                >
                  <CirclePlay size={20} aria-hidden="true" />
                  Start
                </button>
                <button
                  className={`mark-button ${markedEndIndex === currentIndex ? "active end" : ""}`}
                  type="button"
                  onClick={markEnd}
                  disabled={!currentImage || isSingleImage}
                  title="Mark sequence end"
                >
                  <CircleStop size={20} aria-hidden="true" />
                  End
                </button>
                <button
                  className={`mark-button ${isSingleImage ? "active single" : ""}`}
                  type="button"
                  onClick={toggleSingleImage}
                  disabled={!currentImage}
                  title="Mark single image observation"
                >
                  <ImageIcon size={20} aria-hidden="true" />
                  Single
                </button>
              </div>

              <div className="range-strip">
                <span>{selectedRangeLabel}</span>
                <button type="button" onClick={resetMarks} disabled={!hasMarkedRange}>
                  Reset marks
                </button>
              </div>
            </div>

            <div className="thumbnail-grid" aria-label="Loaded image thumbnails">
              {visibleImages.map(({ image, imageIndex }) => {
                const isCurrent = imageIndex === currentIndex;
                const isStart = imageIndex === markedStartIndex;
                const isEnd = imageIndex === markedEndIndex;
                const isReviewed = reviewedNames.has(image.name);

                return (
                  <button
                    className={`thumbnail ${isCurrent ? "current" : ""}`}
                    key={image.id}
                    type="button"
                    onClick={() => setCurrentIndex(imageIndex)}
                    title={image.name}
                    aria-label={`Open ${image.name}`}
                  >
                    <img
                      src={image.thumbnailUrl ?? image.url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(event) => {
                        if (event.currentTarget.getAttribute("src") !== image.url) event.currentTarget.src = image.url;
                      }}
                    />
                    <span className="thumbnail-index">{imageIndex + 1}</span>
                    {isStart || isEnd || isReviewed ? (
                      <span className={`thumbnail-badge ${isStart ? "start" : isEnd ? "end" : "reviewed"}`}>
                        {isStart ? (
                          <CirclePlay size={14} aria-hidden="true" />
                        ) : isEnd ? (
                          <CircleStop size={14} aria-hidden="true" />
                        ) : (
                          <Check size={14} aria-hidden="true" />
                        )}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>

          <aside className="annotation-panel" aria-label="Annotation details">
            <div className="panel-header">
              <div>
                <span className="eyebrow">Annotation</span>
                <h2>Details</h2>
              </div>
              <button
                className="button button-secondary"
                style={{ minHeight: "32px", height: "32px", fontSize: "0.82rem" }}
                type="button"
                onClick={resetForm}
                title="Reset active form inputs"
              >
                Reset Form
              </button>
            </div>

            <div className="form-grid">
              <label>
                Template
                <select value={selectedTemplate} onChange={(event) => handleTemplateChange(event.currentTarget.value)}>
                  <option value="">No template</option>
                  {choices.templates.map((template) => (
                    <option key={template.label} value={template.label}>
                      {template.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="inline-fields">
                <label>
                  Camera Location
                  <select value={draft.cameraLocation} onChange={(event) => updateDraft({ cameraLocation: event.currentTarget.value })}>
                    <option value="">Select</option>
                    {choices.locations.map((loc) => (
                      <option key={loc.name} value={loc.name}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Camera Unit
                  <select value={draft.cameraUnit} onChange={(event) => updateDraft({ cameraUnit: event.currentTarget.value })}>
                    <option value="">Select</option>
                    {choices.cameras.map((camera) => (
                      <option key={camera.name} value={camera.name}>
                        {camera.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                Retrieval date
                <input
                  type="date"
                  value={draft.retrievalDate}
                  onChange={(event) => updateDraft({ retrievalDate: event.currentTarget.value })}
                />
              </label>

              <fieldset className="segmented-control">
                <legend>Category</legend>
                {categories.map((category) => (
                  <button
                    key={category}
                    className={draft.category === category ? "selected" : ""}
                    type="button"
                    onClick={() => handleCategoryChange(category)}
                  >
                    {formatCategoryLabel(category)}
                  </button>
                ))}
              </fieldset>

              <label>
                Species
                <select value={draft.species} onChange={(event) => updateDraft({ species: event.currentTarget.value })}>
                  <option value="">Select</option>
                  {speciesChoices.map((species) => (
                    <option key={species.species_code} value={species.species_code}>
                      {formatSpeciesLabel(species)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="inline-fields">
                <label>
                  Age
                  <select value={draft.age} onChange={(event) => updateDraft({ age: event.currentTarget.value })}>
                    <option value="">Select</option>
                    {choices.ages.map((age) => (
                      <option key={age.code} value={age.code}>
                        {age.code} — {age.age.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Banded
                  <select value={draft.banded} onChange={(event) => updateDraft({ banded: event.currentTarget.value })}>
                    <option value="">Select</option>
                    {choices.banded.map((item) => (
                      <option key={item.banded} value={item.banded}>
                        {item.notes ? `${item.banded} (${item.notes})` : item.banded}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                Behavior
                <select value={draft.behavior} onChange={(event) => updateDraft({ behavior: event.currentTarget.value })}>
                  <option value="">Select</option>
                  {choices.behaviors.map((behavior) => (
                    <option key={behavior.name} value={behavior.name}>
                      {behavior.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Quality
                <select value={draft.quality} onChange={(event) => updateDraft({ quality: event.currentTarget.value })}>
                  <option value="">None</option>
                  {choices.qualities.map((item) => (
                    <option key={item.quality} value={item.quality}>
                      {item.quality}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Reviewer
                <input
                  list="reviewer-options"
                  value={draft.reviewerName}
                  onChange={(event) => updateDraft({ reviewerName: event.currentTarget.value })}
                  placeholder="Name"
                />
                <datalist id="reviewer-options">
                  {choices.teamMembers.map((member) => (
                    <option key={member.name} value={member.name} />
                  ))}
                </datalist>
              </label>

              <div className="inline-fields">
                <label>
                  Start time
                  <input value={sequenceStartTime} onChange={(event) => setSequenceStartTime(event.currentTarget.value)} />
                </label>
                <label>
                  End time
                  <input value={sequenceEndTime} onChange={(event) => setSequenceEndTime(event.currentTarget.value)} />
                </label>
              </div>

              <label>
                Notes
                <textarea
                  rows={4}
                  value={draft.notes}
                  onChange={(event) => updateDraft({ notes: event.currentTarget.value })}
                />
              </label>
            </div>

            {missingFields.length ? (
              <div className="form-alert">
                <TriangleAlert size={20} aria-hidden="true" />
                <span>{missingFields.join(", ")}</span>
              </div>
            ) : null}

            <button className="button button-save" type="button" onClick={saveAnnotation} disabled={!canSubmitAnnotation}>
              <Check size={20} aria-hidden="true" />
              {editingAnnotation ? "Update annotation" : "Save annotation"}
            </button>

            {editingAnnotation ? (
              <button className="button button-secondary button-cancel-edit" type="button" onClick={cancelEditAnnotation}>
                <Undo2 size={20} aria-hidden="true" />
                Cancel edit
              </button>
            ) : null}

            <div className={`sync-note ${syncStatus}`} aria-live="polite">
              {syncMessage || "Local session is ready."}
            </div>
          </aside>
        </main>

        <section className="saved-section" aria-label="Saved annotations">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Current session</span>
              <h2>Saved annotations</h2>
            </div>
            <div className="section-actions">
              <button
                className="button"
                style={{ borderColor: "var(--coral)", color: "var(--coral)", background: "rgba(200, 95, 74, 0.04)" }}
                type="button"
                onClick={clearLocalSession}
                title="Completely clear workspace session (double confirmation)"
              >
                <Trash2 size={20} aria-hidden="true" />
                Reset Session
              </button>
              <button className="button button-secondary" type="button" onClick={exportLocalCsv} disabled={!annotations.length}>
                <Download size={20} aria-hidden="true" />
                Export CSV
              </button>
              <button className="button button-ghost" type="button" onClick={undoLastAnnotation} disabled={!annotations.length}>
                <Undo2 size={20} aria-hidden="true" />
                Undo last
              </button>
              <button className="button button-primary" type="button" onClick={syncAnnotations} disabled={!annotations.length || syncStatus === "syncing"}>
                <RefreshCw size={20} aria-hidden="true" />
                Sync annotations
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Category / Quality</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Species</th>
                  <th>Age</th>
                  <th>Banded</th>
                  <th>Behavior</th>
                  <th>Reviewer</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {recentAnnotations.length ? (
                  recentAnnotations.map(({ annotation, annotationIndex }) => (
                    <tr key={`${annotation["Start Filename"]}-${annotationIndex}`}>
                      <td>
                        {annotation.Quality
                          ? `${formatCategoryLabel(annotation.Category)} (${annotation.Quality})`
                          : annotation["Is Single Image"] === "true"
                            ? "Single"
                            : formatCategoryLabel(annotation.Category)}
                      </td>
                      <td>{compactFileName(annotation["Start Filename"], 28)}</td>
                      <td>{compactFileName(annotation["End Filename"], 28)}</td>
                      <td>{annotation.Species || "—"}</td>
                      <td>{annotation.Age || "—"}</td>
                      <td>{annotation.Banded || "—"}</td>
                      <td>{annotation.Behavior || "—"}</td>
                      <td>{annotation["Reviewer Name"]}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="icon-button"
                            type="button"
                            onClick={() => beginEditAnnotation(annotation, annotationIndex)}
                            aria-label="Edit annotation"
                            title="Edit annotation"
                          >
                            <Pencil size={20} aria-hidden="true" />
                          </button>
                          <button
                            className="icon-button danger"
                            type="button"
                            onClick={() => deleteAnnotation(annotationIndex)}
                            aria-label="Delete annotation"
                            title="Delete annotation"
                          >
                            <Trash2 size={20} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9}>No local annotations saved yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {isFullscreen && currentImage ? (
        <div className="fullscreen-backdrop" role="dialog" aria-modal="true" onClick={() => setIsFullscreen(false)}>
          <button className="fullscreen-close" type="button" onClick={() => setIsFullscreen(false)}>
            Close
          </button>
          <img src={currentImage.url} alt={currentImage.name} onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}
    </>
  );
}
