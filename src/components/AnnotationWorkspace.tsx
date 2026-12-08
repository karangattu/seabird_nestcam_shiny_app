"use client";

import {
  Camera,
  Check,
  CirclePlay,
  Download,
  MonitorDown,
  RefreshCw,
  Server,
  Settings,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fetchChoiceTable, type ChoiceTable } from "@/lib/choices";
import { fetchReviewedMarkers } from "@/lib/annotation-queries";
import { CHOICE_TABLES, subscribeToDatabaseChanges } from "@/lib/realtime";
import { logAuditEvent } from "@/lib/audit-logger";
import {
  buildSpeciesCodeMap,
  type AnnotationRecord,
  type DynamicChoices,
  fallbackChoices,
} from "@/lib/annotation-data";
import { AppLogo } from "@/components/AppLogo";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AnnotationForm } from "@/components/workspace/AnnotationForm";
import { ImageSourcePanel } from "@/components/workspace/ImageSourcePanel";
import { ImageViewer } from "@/components/workspace/ImageViewer";
import { SavedAnnotationsTable } from "@/components/workspace/SavedAnnotationsTable";
import { ThumbnailStrip } from "@/components/workspace/ThumbnailStrip";
import {
  ANNOTATIONS_STORAGE_KEY,
  compactFileName,
  createDefaultDraft,
  DRAFT_STORAGE_KEY,
  formatDateTime,
  getMissingFields,
  isImageFile,
  isTypingTarget,
  makeCsv,
  PREFERRED_CATEGORY_ORDER,
  readStoredAnnotations,
  readStoredDraft,
  recordToDraft,
  todayInputValue,
  writeStoredJson,
  type AnnotationDraft,
  type BeforeInstallPromptEvent,
  type LocalImage,
  type SyncStatus,
  type SynologyListResponse,
} from "@/components/workspace/types";

export function AnnotationWorkspace({ onOpenDashboard }: { onOpenDashboard?: () => void }) {
  const [images, setImages] = useState<LocalImage[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [markedStartIndex, setMarkedStartIndex] = useState<number | null>(null);
  const [markedEndIndex, setMarkedEndIndex] = useState<number | null>(null);
  const [sequenceStartTime, setSequenceStartTime] = useState("");
  const [sequenceEndTime, setSequenceEndTime] = useState("");
  const [isSingleImage, setIsSingleImage] = useState(false);
  const [isSourceExpanded, setIsSourceExpanded] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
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

  const sourceLabel = useMemo(() => {
    if (!images.length) return "No source";
    return images[0]?.source === "synology" ? "Synology NAS" : "Local files";
  }, [images]);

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
      setIsPlaying(false);
      setIsSourceExpanded(nextImages.length === 0);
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

    setIsPlaying(false);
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

    setIsPlaying(false);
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

    setIsPlaying(false);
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
      const loadedImages = result.images.map((image, imageIndex) => ({
        id: `synology-${image.path}-${imageIndex}`,
        name: image.name,
        url: image.url,
        thumbnailUrl: image.thumbnailUrl,
        size: image.size,
        captureTime: image.captureTime,
        lastModified: 0,
        source: "synology" as const,
        path: image.path,
      }));
      setImages(loadedImages);
      setCurrentIndex(0);
      setIsPlaying(false);
      setIsSourceExpanded(loadedImages.length === 0);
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
    setIsPlaying(false);
    setIsSourceExpanded(true);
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

  // Preserve exact power-user keyboard shortcuts (←, →, S, E, I).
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
        setIsPlaying(false);
        goToPreviousImage();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setIsPlaying(false);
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
            <ThemeToggle />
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
              {annotations.length > 0 && syncStatus !== "syncing" ? (
                <span className="sync-count-badge" aria-label={`${annotations.length} unsynced`}>
                  {annotations.length}
                </span>
              ) : null}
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

            <ImageSourcePanel
              imageCount={images.length}
              sourceLabel={sourceLabel}
              isExpanded={isSourceExpanded}
              onToggleExpanded={() => setIsSourceExpanded((prev) => !prev)}
              onFilesSelected={handleFilesSelected}
              synologyFolder={synologyFolder}
              onSynologyFolderChange={setSynologyFolder}
              synologyLimit={synologyLimit}
              onSynologyLimitChange={setSynologyLimit}
              isLoadingSynology={isLoadingSynology}
              onLoadSynologyImages={loadSynologyImages}
            />

            <ImageViewer
              images={images}
              currentIndex={currentIndex}
              currentImage={currentImage}
              markedStartIndex={markedStartIndex}
              markedEndIndex={markedEndIndex}
              isSingleImage={isSingleImage}
              hasMarkedRange={hasMarkedRange}
              selectedRangeLabel={selectedRangeLabel}
              isPlaying={isPlaying}
              onPlayingChange={setIsPlaying}
              onPreviousImage={goToPreviousImage}
              onNextImage={goToNextImage}
              onMarkStart={markStart}
              onMarkEnd={markEnd}
              onToggleSingleImage={toggleSingleImage}
              onResetMarks={resetMarks}
            />

            <ThumbnailStrip
              images={images}
              currentIndex={currentIndex}
              markedStartIndex={markedStartIndex}
              markedEndIndex={markedEndIndex}
              reviewedNames={reviewedNames}
              onSelectIndex={(index) => {
                setIsPlaying(false);
                setCurrentIndex(index);
              }}
            />
          </section>

          <AnnotationForm
            choices={choices}
            categories={categories}
            speciesChoices={speciesChoices}
            selectedTemplate={selectedTemplate}
            draft={draft}
            sequenceStartTime={sequenceStartTime}
            sequenceEndTime={sequenceEndTime}
            missingFields={missingFields}
            editingAnnotation={editingAnnotation}
            canSubmitAnnotation={canSubmitAnnotation}
            syncStatus={syncStatus}
            syncMessage={syncMessage}
            onTemplateChange={handleTemplateChange}
            onUpdateDraft={updateDraft}
            onCategoryChange={handleCategoryChange}
            onSequenceStartTimeChange={setSequenceStartTime}
            onSequenceEndTimeChange={setSequenceEndTime}
            onSaveAnnotation={saveAnnotation}
            onCancelEditAnnotation={cancelEditAnnotation}
            onResetForm={resetForm}
          />
        </main>

        <SavedAnnotationsTable
          annotations={annotations}
          recentAnnotations={recentAnnotations}
          syncStatus={syncStatus}
          onClearLocalSession={clearLocalSession}
          onExportLocalCsv={exportLocalCsv}
          onUndoLastAnnotation={undoLastAnnotation}
          onSyncAnnotations={syncAnnotations}
          onBeginEditAnnotation={beginEditAnnotation}
          onDeleteAnnotation={deleteAnnotation}
        />
      </div>
    </>
  );
}
