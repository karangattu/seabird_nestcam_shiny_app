"use client";

import { AlertCircle, Check, CloudOff, Download, HelpCircle, MonitorDown, RefreshCw, Settings } from "lucide-react";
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
import { HelpDialog } from "@/components/HelpDialog";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AnnotationForm } from "@/components/workspace/AnnotationForm";
import { ImageSourcePanel } from "@/components/workspace/ImageSourcePanel";
import { readPreference, selectionSignature, SESSION_KEY, type ReviewSession } from "./workspace/session";
import { ProgressNotice, useReviewProgress } from "./ReviewProgress";
import { FrameJump } from "@/components/workspace/FrameJump";
import { ImageViewer } from "@/components/workspace/ImageViewer";
import { SavedAnnotationsTable } from "@/components/workspace/SavedAnnotationsTable";
import { ThumbnailStrip } from "@/components/workspace/ThumbnailStrip";
import {
  ANNOTATIONS_STORAGE_KEY,
  annotationToDbRow,
  compactFileName,
  createDefaultDraft,
  createUuid,
  DRAFT_STORAGE_KEY,
  getMissingFields,
  isImageFile,
  isTypingTarget,
  makeCsv,
  MAX_SYNCED_SESSION_ROWS,
  PENDING_DELETES_STORAGE_KEY,
  PREFERRED_CATEGORY_ORDER,
  pruneSyncedAnnotations,
  readPendingDeletes,
  readStoredAnnotations,
  readStoredDraft,
  recordToDraft,
  todayInputValue,
  writeStoredJson,
  type AnnotationDraft,
  type BeforeInstallPromptEvent,
  type LocalImage,
  type PendingDelete,
  type SessionAnnotation,
  type SyncStatus,
  type SynologyListResponse,
} from "@/components/workspace/types";

import { cameraZone, useCapture, timeWarning } from "@/lib/capture-time";
import { hasBatch, coveredNames, indexFrames, sameBatch, type Marker } from "@/lib/review";

export function AnnotationWorkspace({
  onOpenDashboard,
  active = true,
}: {
  onOpenDashboard?: () => void;
  active?: boolean;
}) {
  const [images, setImages] = useState<LocalImage[]>([]);
  const [saved, setSaved] = useState(() => readPreference<ReviewSession | null>(SESSION_KEY, null));
  const [filter, setFilter] = useState<ReviewSession["filter"]>("all");
  const resumeInput = useRef<HTMLInputElement>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [markedStartIndex, setMarkedStartIndex] = useState<number | null>(null);
  const [markedEndIndex, setMarkedEndIndex] = useState<number | null>(null);
  const [zone, setZone] = useState(cameraZone);
  const [manualStart, setSequenceStartTime] = useState<string | null>(null);
  const [manualEnd, setSequenceEndTime] = useState<string | null>(null);
  const currentCapture = useCapture(images[currentIndex], zone);
  const startCapture = useCapture(images[markedStartIndex ?? -1], zone);
  const endCapture = useCapture(images[markedEndIndex ?? -1], zone);
  const sequenceStartTime = manualStart ?? startCapture.time;
  const sequenceEndTime = manualEnd ?? endCapture.time;
  const readingTime = (manualStart === null && startCapture.pending) || (manualEnd === null && endCapture.pending);
  const [isSingleImage, setIsSingleImage] = useState(false);
  const [isSourceExpanded, setIsSourceExpanded] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [recent, setRecent] = useState(() => readPreference<string[]>("nest-recent", []));
  const [skipReviewed, setSkipReviewed] = useState(() => readPreference("nest-skip", false));
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [draft, setDraft] = useState<AnnotationDraft>(() => readStoredDraft());
  const [annotations, setAnnotations] = useState<SessionAnnotation[]>(() => readStoredAnnotations());
  const [pendingDeletes, setPendingDeletes] = useState<PendingDelete[]>(() => readPendingDeletes());
  const [dbAnnotations, setDbAnnotations] = useState<Marker[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [isFlushing, setIsFlushing] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [beforeEdit, setBeforeEdit] = useState<AnnotationDraft | null>(null);
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [synologyFolder, setSynologyFolder] = useState("");
  const [synologyLimit, setSynologyLimit] = useState(300);
  const [isLoadingSynology, setIsLoadingSynology] = useState(false);
  const listing = useRef<AbortController | null>(null);
  const [nasTotal, setNasTotal] = useState(0);
  const [loadedFolder, setLoadedFolder] = useState("");
  const [interrupted, setInterrupted] = useState<number | null>(null);
  useEffect(() => () => listing.current?.abort(), []);
  const [choices, setChoices] = useState<DynamicChoices>(fallbackChoices);
  const objectUrlsRef = useRef<string[]>([]);

  const isMountedRef = useRef(true);
  const annotationsRef = useRef(annotations);
  const pendingDeletesRef = useRef(pendingDeletes);
  const editingAnnotationIdRef = useRef(editingAnnotationId);
  const isFlushingRef = useRef(false);
  const needsAnotherPassRef = useRef(false);
  const inFlightUpsertIdsRef = useRef<Set<string>>(new Set());

  annotationsRef.current = annotations;
  pendingDeletesRef.current = pendingDeletes;
  editingAnnotationIdRef.current = editingAnnotationId;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const sessionDraft = beforeEdit ?? draft;
  const batch = useMemo(
    () => ({
      camera_location: sessionDraft.cameraLocation,
      camera_unit: sessionDraft.cameraUnit,
      retrieval_date: sessionDraft.retrievalDate,
    }),
    [sessionDraft.cameraLocation, sessionDraft.cameraUnit, sessionDraft.retrievalDate],
  );
  const frameNames = useMemo(() => images.map((image) => image.name), [images]);
  const duplicateNames = useMemo(
    () => new Set([...indexFrames(frameNames)].filter(([, i]) => i < 0).map(([name]) => name)),
    [frameNames],
  );
  const progress = useReviewProgress();
  const decisions = progress?.decisions;
  const lastEmpty = useMemo(
    () =>
      decisions
        ?.filter((row) => sameBatch(batch, row) && row.reviewer_name === draft.reviewerName)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0],
    [batch, decisions, draft.reviewerName],
  );
  const reviewedNames = useMemo(() => {
    const rows = new Map(dbAnnotations.map((row) => [row.id, row]));
    for (const item of annotations) {
      if (item.syncState !== "synced" || !isOnline) rows.set(item.id, annotationToDbRow(item));
    }
    for (const item of pendingDeletes) rows.delete(item.id);
    return coveredNames(frameNames, batch, [...rows.values(), ...(decisions ?? [])]);
  }, [frameNames, batch, annotations, dbAnnotations, pendingDeletes, isOnline, decisions]);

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
    if (!hasBatch(batch)) return;
    async function loadDbAnnotations() {
      const request = ++latestRequest;
      try {
        const data = await fetchReviewedMarkers(batch);
        if (isMounted && request === latestRequest) setDbAnnotations(data);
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
  }, [batch, isOnline]);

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
  const editingAnnotation = useMemo(
    () => (editingAnnotationId === null ? null : (annotations.find((item) => item.id === editingAnnotationId) ?? null)),
    [annotations, editingAnnotationId],
  );
  const canSubmitAnnotation = !readingTime && (editingAnnotation ? missingFields.length === 0 : canSave);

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

  const visibleAnnotations = useMemo(() => {
    const reversed = [...annotations].reverse();
    let syncedShown = 0;
    return reversed.filter((item) => {
      if (item.syncState !== "synced" || item.id === editingAnnotationId) {
        return true;
      }
      if (syncedShown < MAX_SYNCED_SESSION_ROWS) {
        syncedShown++;
        return true;
      }
      return false;
    });
  }, [annotations, editingAnnotationId]);

  const pendingUpsertCount = useMemo(
    () => annotations.filter((item) => item.syncState === "pending").length,
    [annotations],
  );
  const failedUpsertCount = useMemo(
    () => annotations.filter((item) => item.syncState === "error").length,
    [annotations],
  );
  const pendingDeleteCount = useMemo(
    () => pendingDeletes.filter((item) => item.syncState === "pending").length,
    [pendingDeletes],
  );
  const failedDeleteCount = useMemo(
    () => pendingDeletes.filter((item) => item.syncState === "error").length,
    [pendingDeletes],
  );
  const pendingTotal = pendingUpsertCount + pendingDeleteCount;
  const failedTotal = failedUpsertCount + failedDeleteCount;
  const unsyncedTotal = pendingTotal + failedTotal;
  const isSyncingAnnotations = useMemo(
    () => isFlushing || annotations.some((item) => item.syncState === "syncing"),
    [annotations, isFlushing],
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

  const signature = useMemo(() => selectionSignature(images), [images]);
  useEffect(() => {
    if (!currentImage) return;
    const session: ReviewSession = {
      folder: loadedFolder,
      source: currentImage.source,
      current: currentIndex,
      name: currentImage.name,
      total: nasTotal || images.length,
      indexed: images.length,
      signature,
      reviewed: reviewedNames.size,
      start: markedStartIndex,
      end: markedEndIndex,
      manualStart,
      manualEnd,
      single: isSingleImage,
      filter,
      draft,
      beforeEdit,
      template: selectedTemplate,
      editing: editingAnnotationId,
    };
    writeStoredJson(SESSION_KEY, session);
  }, [
    currentImage,
    loadedFolder,
    currentIndex,
    nasTotal,
    images.length,
    signature,
    reviewedNames.size,
    markedStartIndex,
    markedEndIndex,
    manualStart,
    manualEnd,
    isSingleImage,
    filter,
    draft,
    beforeEdit,
    selectedTemplate,
    editingAnnotationId,
  ]);

  const restore = useCallback((session: ReviewSession) => {
    setDraft(session.draft);
    setCurrentIndex(session.current);
    setMarkedStartIndex(session.start);
    setMarkedEndIndex(session.end);
    setSequenceStartTime(session.manualStart);
    setSequenceEndTime(session.manualEnd);
    setIsSingleImage(session.single);
    setFilter(session.filter);
    setSelectedTemplate(session.template);
    setEditingAnnotationId(session.editing);
    setBeforeEdit(session.beforeEdit ?? null);
    setSaved(null);
    setSyncStatus("idle");
    setSyncMessage("Review resumed.");
  }, []);

  const replaceImages = useCallback(
    (files: File[], resume?: ReviewSession) => {
      const sorted = files.filter(isImageFile).sort((a, b) => a.name.localeCompare(b.name));
      if (resume && (sorted.length !== resume.total || selectionSignature(sorted) !== resume.signature)) {
        setSyncStatus("error");
        setSyncMessage("The files differ from your saved session. Select the original files to resume.");
        return;
      }
      listing.current?.abort();
      setIsLoadingSynology(false);
      setNasTotal(0);
      setLoadedFolder("");
      setInterrupted(null);
      clearObjectUrls();
      const nextImages = sorted.map((file, fileIndex) => {
        const objectUrl = URL.createObjectURL(file);
        objectUrlsRef.current.push(objectUrl);
        return {
          id: `${file.name}-${file.size}-${file.lastModified}-${fileIndex}`,
          name: file.name,
          url: objectUrl,
          size: file.size,
          file,
          lastModified: file.lastModified,
          source: "local" as const,
        };
      });

      setImages(nextImages);
      setCurrentIndex(0);
      setIsPlaying(false);
      setIsSourceExpanded(nextImages.length === 0);
      resetMarks();
      setFilter("all");
      setLoadedFolder("");
      if (beforeEdit) setDraft(beforeEdit);
      setBeforeEdit(null);
      setEditingAnnotationId(null);
      if (resume) restore(resume);
      else if (nextImages.length) setSaved(null);
    },
    [beforeEdit, clearObjectUrls, resetMarks, restore],
  );

  const goToPreviousImage = useCallback(() => {
    setCurrentIndex((previousIndex) => Math.max(0, previousIndex - 1));
  }, []);

  const goToNextImage = useCallback(() => {
    setCurrentIndex((previousIndex) => Math.max(0, Math.min(images.length - 1, previousIndex + 1)));
  }, [images.length]);

  const markStart = useCallback(() => {
    if (!currentImage || isSingleImage) {
      return;
    }

    setIsPlaying(false);
    setMarkedStartIndex(markedStartIndex === currentIndex ? null : currentIndex);
    setSequenceStartTime(null);
  }, [currentImage, currentIndex, isSingleImage, markedStartIndex]);

  const markEnd = useCallback(() => {
    if (!currentImage || isSingleImage) return;
    setIsPlaying(false);
    setMarkedEndIndex(markedEndIndex === currentIndex ? null : currentIndex);
    setSequenceEndTime(null);
  }, [currentImage, currentIndex, isSingleImage, markedEndIndex]);

  const toggleSingleImage = useCallback(() => {
    if (!currentImage) return;
    setIsPlaying(false);
    if (isSingleImage) {
      resetMarks();
      return;
    }
    setIsSingleImage(true);
    setMarkedStartIndex(currentIndex);
    setMarkedEndIndex(currentIndex);
    setSequenceStartTime(null);
    setSequenceEndTime(null);
  }, [currentImage, currentIndex, resetMarks, isSingleImage]);

  const handleFilesSelected = useCallback(
    (fileList: FileList | File[]) => {
      replaceImages(Array.from(fileList));
    },
    [replaceImages],
  );

  const loadSynologyImages = useCallback(
    async (folder = synologyFolder, offset = 0, resume?: ReviewSession) => {
      const restoring: LocalImage[] = [];
      listing.current?.abort();
      const controller = new AbortController();
      listing.current = controller;
      setIsLoadingSynology(true);
      setInterrupted(null);
      const seen = new Set(offset ? images.map((image) => image.path) : []);
      let expected = offset ? nasTotal : 0;
      try {
        for (;;) {
          const params = new URLSearchParams({ folder, limit: String(synologyLimit), offset: String(offset) });
          const response = await fetch("/api/synology/list?" + params, {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
          });
          const result = (await response.json()) as SynologyListResponse;
          if (controller.signal.aborted) return;
          if (!response.ok || !result.configured)
            throw new Error(result.message || "Synology is unavailable. Check the server settings.");
          const total = result.total ?? result.images.length;
          if (offset && total !== expected) throw new Error("Folder contents changed. Reload the folder.");
          expected = total;
          const page = result.images.map((image) => {
            if (seen.has(image.path)) throw new Error("Folder order changed. Reload the folder.");
            seen.add(image.path);
            return {
              ...image,
              id: "synology-" + image.path,
              source: "synology" as const,
              lastModified: image.lastModified ?? 0,
            };
          });
          if (result.nextOffset != null && result.nextOffset <= offset)
            throw new Error("NAS returned an incomplete page.");
          if (resume) {
            restoring.push(...page);
            if (result.nextOffset == null) {
              if (
                restoring.length !== resume.total ||
                selectionSignature(restoring.slice(0, resume.indexed)) !== resume.signature
              ) {
                throw new Error("Folder contents changed. Load the folder as a new session.");
              }
              clearObjectUrls();
              setImages(restoring);
              setSynologyFolder(folder);
              setLoadedFolder(folder);
              setNasTotal(total);
              setIsPlaying(false);
              setIsSourceExpanded(false);
              restore(resume);
            }
          } else if (offset === 0) {
            setFilter("all");
            if (beforeEdit) setDraft(beforeEdit);
            setBeforeEdit(null);
            setEditingAnnotationId(null);
            if (total) setSaved(null);
            clearObjectUrls();
            folder = folder || result.defaultFolder || "";
            setLoadedFolder(folder);
            setSynologyFolder(folder);
            setCurrentIndex(0);
            setIsPlaying(false);
            setIsSourceExpanded(total === 0);
            resetMarks();
            setImages(page);
            setNasTotal(total);
          } else {
            setImages((previous) => previous.concat(page));
          }
          if (result.nextOffset == null) break;
          offset = result.nextOffset;
        }
        setSyncStatus("success");
        setSyncMessage("Loaded " + seen.size + " Synology images.");
      } catch (error) {
        if (controller.signal.aborted) return;
        if (offset && !resume) setInterrupted(offset);
        setSyncStatus("error");
        setSyncMessage(error instanceof Error ? error.message : "Could not load Synology images.");
      } finally {
        if (!controller.signal.aborted) setIsLoadingSynology(false);
      }
    },
    [clearObjectUrls, resetMarks, synologyFolder, synologyLimit, images, nasTotal, restore, beforeEdit],
  );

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

      const updated = [templateLabel, ...recent.filter((label) => label !== templateLabel)].slice(0, 5);
      setRecent(updated);
      writeStoredJson("nest-recent", updated);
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
    [speciesByCode, templateByLabel, recent],
  );

  const flushSyncQueue = useCallback(async (options?: { force?: boolean }) => {
    if (isFlushingRef.current) {
      needsAnotherPassRef.current = true;
      return;
    }

    if (!options?.force && typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }

    const upserts = annotationsRef.current.filter(
      (item) => item.syncState === "pending" || (options?.force && item.syncState === "error"),
    );
    const initialDeletes = pendingDeletesRef.current.filter(
      (item) => item.syncState === "pending" || (options?.force && item.syncState === "error"),
    );

    if (!upserts.length && !initialDeletes.length) {
      return;
    }

    isFlushingRef.current = true;
    setIsFlushing(true);

    let passHadError = false;
    let didCreate = false;
    let didUpdate = false;
    let didDelete = false;

    try {
      if (upserts.length) {
        const snapshots = upserts.map((anno) => ({
          id: anno.id,
          revision: anno.revision,
          hasSynced: anno.hasSynced,
          record: anno,
          payload: annotationToDbRow(anno),
        }));
        const snapshotById = new Map(snapshots.map((snap) => [snap.id, snap]));

        for (const snap of snapshots) {
          inFlightUpsertIdsRef.current.add(snap.id);
        }

        const nextSyncing = annotationsRef.current.map((item) => {
          const snap = snapshotById.get(item.id);
          return snap && item.revision === snap.revision
            ? { ...item, syncState: "syncing" as const, syncError: undefined }
            : item;
        });
        annotationsRef.current = nextSyncing;
        setAnnotations(nextSyncing);

        try {
          const { error } = await supabase.from("annotations").upsert(
            snapshots.map((snap) => snap.payload),
            { onConflict: "id" },
          );
          if (error) {
            throw new Error(error.message || "Supabase sync failed.");
          }

          for (const snap of snapshots) {
            inFlightUpsertIdsRef.current.delete(snap.id);
          }

          const updatedAnnotations = pruneSyncedAnnotations(
            annotationsRef.current.map((item) => {
              const snap = snapshotById.get(item.id);
              if (!snap) return item;
              if (item.revision !== snap.revision) {
                needsAnotherPassRef.current = true;
                return { ...item, hasSynced: true, syncError: undefined };
              }
              return { ...item, syncState: "synced" as const, hasSynced: true, syncError: undefined };
            }),
            editingAnnotationIdRef.current,
          );
          annotationsRef.current = updatedAnnotations;
          if (isMountedRef.current) {
            setAnnotations(updatedAnnotations);
            setDbAnnotations((prev) => {
              const deletedIds = new Set(pendingDeletesRef.current.map((item) => item.id));
              const nextById = new Map(prev.map((row) => [row.id, row]));
              for (const snap of snapshots) {
                if (!deletedIds.has(snap.id)) {
                  nextById.set(snap.id, annotationToDbRow(snap.record));
                }
              }
              return Array.from(nextById.values());
            });
          }

          const creates = snapshots.filter((snap) => !snap.hasSynced);
          const updates = snapshots.filter((snap) => snap.hasSynced);
          if (creates.length === 1) {
            didCreate = true;
            const single = creates[0];
            void logAuditEvent({
              table_name: "annotations",
              action: "CREATE",
              record_id: single.id,
              user_name: single.record["Reviewer Name"] || "Unknown",
              new_data: single.payload,
              summary: `Added annotation ${single.record["Start Filename"]} to ${single.record["End Filename"]} (${single.record["Camera Location"] || "Unknown"})`,
            });
          } else if (creates.length > 1) {
            didCreate = true;
            void logAuditEvent({
              table_name: "annotations",
              action: "CREATE",
              user_name: creates[0].record["Reviewer Name"] || "Unknown",
              new_data: { count: creates.length, sample: creates[0].payload },
              summary: `Synced ${creates.length} annotation(s) for location ${creates[0].record["Camera Location"] || "Unknown"}`,
            });
          }

          for (const upd of updates) {
            didUpdate = true;
            void logAuditEvent({
              table_name: "annotations",
              action: "UPDATE",
              record_id: upd.id,
              user_name: upd.record["Reviewer Name"] || "Unknown",
              new_data: upd.payload,
              summary: `Updated annotation ${upd.record["Start Filename"]} to ${upd.record["End Filename"]}`,
            });
          }
        } catch (err) {
          passHadError = true;
          for (const snap of snapshots) {
            inFlightUpsertIdsRef.current.delete(snap.id);
          }
          const message = err instanceof Error ? err.message : "Supabase sync failed.";
          const errored = annotationsRef.current.map((item) => {
            const snap = snapshotById.get(item.id);
            return snap && item.revision === snap.revision
              ? { ...item, syncState: "error" as const, syncError: message }
              : item;
          });
          annotationsRef.current = errored;
          if (isMountedRef.current) {
            setAnnotations(errored);
            setSyncStatus("error");
            setSyncMessage(`Saved locally — sync failed: ${message}`);
          }
        }
      }

      const deletesToRun = pendingDeletesRef.current.filter(
        (item) => item.syncState === "pending" || (options?.force && item.syncState === "error"),
      );

      for (const del of deletesToRun) {
        try {
          const { error } = await supabase.from("annotations").delete().eq("id", del.id);
          if (error) {
            throw new Error(error.message || "Could not delete annotation from Supabase.");
          }

          didDelete = true;
          const remaining = pendingDeletesRef.current.filter((item) => item.id !== del.id);
          pendingDeletesRef.current = remaining;
          if (isMountedRef.current) {
            setPendingDeletes(remaining);
            setDbAnnotations((prev) => prev.filter((row) => row.id !== del.id));
          }

          void logAuditEvent({
            table_name: "annotations",
            action: "DELETE",
            record_id: del.id,
            user_name: del.reviewerName || "Unknown",
            old_data: del.oldData,
            summary: `Deleted annotation ${del.startFilename} to ${del.endFilename}`,
          });
        } catch (err) {
          passHadError = true;
          const message = err instanceof Error ? err.message : "Delete sync failed.";
          const updatedDeletes = pendingDeletesRef.current.map((item) =>
            item.id === del.id ? { ...item, syncState: "error" as const, syncError: message } : item,
          );
          pendingDeletesRef.current = updatedDeletes;
          if (isMountedRef.current) {
            setPendingDeletes(updatedDeletes);
            setSyncStatus("error");
            setSyncMessage(`Removed locally — delete failed: ${message}`);
          }
        }
      }
    } finally {
      isFlushingRef.current = false;
      if (isMountedRef.current) {
        setIsFlushing(false);
        if (needsAnotherPassRef.current) {
          needsAnotherPassRef.current = false;
          void flushSyncQueue();
        } else if (!passHadError && (didCreate || didUpdate || didDelete)) {
          const hasAnyRemainingFailures =
            annotationsRef.current.some((item) => item.syncState === "error") ||
            pendingDeletesRef.current.some((item) => item.syncState === "error");
          if (!hasAnyRemainingFailures) {
            setSyncStatus("success");
            if (didUpdate && !didCreate && !didDelete) {
              setSyncMessage("Updated in Supabase.");
            } else if (didDelete && !didCreate && !didUpdate) {
              setSyncMessage("Deleted from Supabase.");
            } else {
              setSyncMessage("Synced to Supabase.");
            }
          }
        }
      }
    }
  }, []);

  const retrySyncNow = useCallback(() => {
    const retriedAnnotations = annotationsRef.current.map((item) =>
      item.syncState === "error" ? { ...item, syncState: "pending" as const, syncError: undefined } : item,
    );
    const retriedDeletes = pendingDeletesRef.current.map((item) =>
      item.syncState === "error" ? { ...item, syncState: "pending" as const, syncError: undefined } : item,
    );
    annotationsRef.current = retriedAnnotations;
    pendingDeletesRef.current = retriedDeletes;
    setAnnotations(retriedAnnotations);
    setPendingDeletes(retriedDeletes);
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    void flushSyncQueue({ force: true });
  }, [flushSyncQueue]);

  useEffect(() => {
    if (!isOnline || isFlushingRef.current) return;
    if (pendingUpsertCount > 0 || pendingDeleteCount > 0) {
      void flushSyncQueue();
    }
  }, [flushSyncQueue, isOnline, pendingDeleteCount, pendingUpsertCount]);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
      const nextAnnotations = annotationsRef.current.map((item) =>
        item.syncState === "error" ? { ...item, syncState: "pending" as const, syncError: undefined } : item,
      );
      const nextDeletes = pendingDeletesRef.current.map((item) =>
        item.syncState === "error" ? { ...item, syncState: "pending" as const, syncError: undefined } : item,
      );
      annotationsRef.current = nextAnnotations;
      pendingDeletesRef.current = nextDeletes;
      setAnnotations(nextAnnotations);
      setPendingDeletes(nextDeletes);
      void flushSyncQueue({ force: true });
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [flushSyncQueue]);

  useEffect(() => {
    if (unsyncedTotal === 0 && !isSyncingAnnotations) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isSyncingAnnotations, unsyncedTotal]);

  const saveAnnotation = useCallback(() => {
    const currentEditingRecord =
      editingAnnotationId === null ? null : (annotations.find((item) => item.id === editingAnnotationId) ?? null);
    const requiresMarkedImages = !currentEditingRecord;

    if (!canSubmitAnnotation || (requiresMarkedImages && (markedStartIndex === null || markedEndIndex === null))) {
      setSyncStatus("error");
      setSyncMessage(
        missingFields.length ? `Missing: ${missingFields.join(", ")}` : "Mark a start and end image before saving.",
      );
      return;
    }

    if (!isSingleImage && markedStartIndex !== null && markedEndIndex !== null && markedEndIndex < markedStartIndex) {
      setSyncStatus("error");
      setSyncMessage("End image cannot be before the start image.");
      return;
    }

    const startImage = markedStartIndex === null ? null : images[markedStartIndex];
    const endImage = markedEndIndex === null ? null : images[markedEndIndex];
    const startFilename = startImage?.name ?? currentEditingRecord?.["Start Filename"] ?? "";
    const endFilename = endImage?.name ?? currentEditingRecord?.["End Filename"] ?? "";

    if (duplicateNames.size && (startImage || endImage)) {
      setSyncStatus("error");
      setSyncMessage("Select files with unique names before marking this range.");
      return;
    }
    if (!startFilename || !endFilename) {
      setSyncStatus("error");
      setSyncMessage("Mark a start and end image before saving.");
      return;
    }

    const effectiveCategory = draft.species ? draft.category : draft.quality ? "quality" : draft.category || "quality";

    const isEdit = currentEditingRecord !== null;
    const record: SessionAnnotation = {
      id: currentEditingRecord ? currentEditingRecord.id : createUuid(),
      syncState: "pending",
      hasSynced: currentEditingRecord ? currentEditingRecord.hasSynced : false,
      revision: currentEditingRecord ? currentEditingRecord.revision + 1 : 1,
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
      "Sequence Start Time": sequenceStartTime,
      "Sequence End Time": sequenceEndTime,
      "Is Single Image": String(isSingleImage),
      "Reviewer Name": draft.reviewerName,
      Notes: draft.notes,
    };

    const nextAnnotations = isEdit
      ? annotationsRef.current.map((annotation) => (annotation.id === record.id ? record : annotation))
      : [...annotationsRef.current, record];
    annotationsRef.current = nextAnnotations;
    setAnnotations(nextAnnotations);

    if (isOnline) {
      setSyncStatus("syncing");
      setSyncMessage(isEdit ? "Saved locally — updating Supabase…" : "Saved locally — syncing to Supabase…");
    } else {
      setSyncStatus("success");
      setSyncMessage("Saved locally (offline). Will sync automatically when back online.");
    }

    setEditingAnnotationId(null);
    setSelectedTemplate("");
    if (beforeEdit) setDraft(beforeEdit);
    else updateDraft({ notes: "", quality: "" });
    setBeforeEdit(null);
    resetMarks();
    if (markedEndIndex !== null && images.length) {
      setIsPlaying(false);
      let next = Math.min(images.length - 1, markedEndIndex + 1);
      if (skipReviewed && !isEdit && markedStartIndex !== null) {
        next = markedEndIndex;
        for (let step = 1; step <= images.length; step++) {
          const index = (markedEndIndex + step) % images.length;
          if ((index < markedStartIndex || index > markedEndIndex) && !reviewedNames.has(images[index].name)) {
            next = index;
            break;
          }
        }
      }
      setCurrentIndex(next);
    }
  }, [
    annotations,
    beforeEdit,
    duplicateNames,
    skipReviewed,
    reviewedNames,
    canSubmitAnnotation,
    draft,
    editingAnnotationId,
    images,
    isOnline,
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
    (annotation: SessionAnnotation) => {
      setBeforeEdit(sessionDraft);
      setEditingAnnotationId(annotation.id);
      setSelectedTemplate("");
      setDraft(recordToDraft(annotation));
      setSequenceStartTime(annotation["Sequence Start Time"]);
      setSequenceEndTime(annotation["Sequence End Time"]);
      setIsSingleImage(annotation["Is Single Image"] === "true");

      const positions = sameBatch(batch, annotationToDbRow(annotation))
        ? indexFrames(frameNames)
        : new Map<string, number>();
      const startIndex = positions.get(annotation["Start Filename"]) ?? -1;
      const endIndex = positions.get(annotation["End Filename"]) ?? -1;
      setMarkedStartIndex(startIndex >= 0 ? startIndex : null);
      setMarkedEndIndex(endIndex >= 0 ? endIndex : null);
      if (startIndex >= 0) {
        setCurrentIndex(startIndex);
      }
      setSyncStatus("idle");
      setSyncMessage("Editing annotation.");
    },
    [batch, frameNames, sessionDraft],
  );

  const cancelEditAnnotation = useCallback(() => {
    setEditingAnnotationId(null);
    setSelectedTemplate("");
    if (beforeEdit) setDraft(beforeEdit);
    setBeforeEdit(null);
    resetMarks();
    setSyncStatus("idle");
    setSyncMessage("Edit cancelled.");
  }, [resetMarks, beforeEdit]);

  const deleteAnnotation = useCallback(
    (id: string) => {
      const target = annotationsRef.current.find((item) => item.id === id);
      const nextAnnotations = annotationsRef.current.filter((item) => item.id !== id);
      annotationsRef.current = nextAnnotations;
      setAnnotations(nextAnnotations);

      if (editingAnnotationIdRef.current === id) {
        cancelEditAnnotation();
      }

      if (target && (target.hasSynced || inFlightUpsertIdsRef.current.has(target.id))) {
        const entry: PendingDelete = {
          id: target.id,
          startFilename: target["Start Filename"],
          endFilename: target["End Filename"],
          reviewerName: target["Reviewer Name"],
          oldData: annotationToDbRow(target),
          syncState: "pending",
        };
        const nextDeletes = pendingDeletesRef.current.some((item) => item.id === target.id)
          ? pendingDeletesRef.current
          : [...pendingDeletesRef.current, entry];
        pendingDeletesRef.current = nextDeletes;
        setPendingDeletes(nextDeletes);
        setDbAnnotations((prev) => prev.filter((row) => row.id !== target.id));
        if (isFlushingRef.current) {
          needsAnotherPassRef.current = true;
        }

        if (isOnline) {
          setSyncStatus("syncing");
          setSyncMessage("Removing annotation from Supabase…");
        } else {
          setSyncStatus("success");
          setSyncMessage("Removed locally (offline). Will delete from Supabase when back online.");
        }
      } else {
        setSyncStatus("success");
        setSyncMessage("Annotation removed.");
      }
    },
    [isOnline, cancelEditAnnotation],
  );

  function markEmpty() {
    if (!progress || !currentImage || editingAnnotation) return;
    const start = markedStartIndex ?? currentIndex;
    const end = markedEndIndex ?? currentIndex;
    if ((markedStartIndex === null) !== (markedEndIndex === null) || end < start) {
      setSyncStatus("error");
      setSyncMessage("Mark both ends in order, or clear the marks to review one frame.");
      return;
    }
    if (images.slice(start, end + 1).some((image) => reviewedNames.has(image.name))) {
      setSyncStatus("error");
      setSyncMessage("This range includes reviewed frames. Select only unreviewed frames.");
      return;
    }
    if (end > start && !window.confirm("Record no activity for " + (end - start + 1) + " frames?")) return;
    if (
      !progress.change({
        table: "review_decisions",
        row: {
          ...batch,
          id: createUuid(),
          reviewer_name: draft.reviewerName,
          created_at: new Date().toISOString(),
          start_filename: images[start].name,
          end_filename: images[end].name,
        },
      })
    )
      return;
    setIsPlaying(false);
    resetMarks();
    setCurrentIndex(Math.min(end + 1, images.length - 1));
    setSyncStatus("success");
    setSyncMessage("Recorded no activity for " + (end - start + 1) + " frame(s).");
  }

  const undoLastAnnotation = useCallback(() => {
    const list = annotationsRef.current;
    if (!list.length) {
      return;
    }
    deleteAnnotation(list[list.length - 1].id);
  }, [deleteAnnotation]);

  const resetForm = useCallback(() => {
    if (beforeEdit) setDraft(beforeEdit);
    setBeforeEdit(null);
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
    setEditingAnnotationId(null);
    setSyncStatus("idle");
    setSyncMessage("Form fields cleared.");
  }, [beforeEdit, resetMarks, updateDraft]);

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
    const unsyncedAnnotations = annotationsRef.current.filter((item) => item.syncState !== "synced").length;
    const message =
      unsyncedAnnotations > 0
        ? `You have ${unsyncedAnnotations} unsynced annotation(s) that have not been saved to Supabase yet. Clear local images, marks, and unsynced annotations anyway?`
        : "Clear local images, marks, and session list? Synced annotations remain safely stored in Supabase.";
    const confirmed = window.confirm(message);
    if (!confirmed) {
      return;
    }

    listing.current?.abort();
    setIsLoadingSynology(false);
    setNasTotal(0);
    setInterrupted(null);
    clearObjectUrls();
    setImages([]);
    setSaved(null);
    localStorage.removeItem(SESSION_KEY);
    setCurrentIndex(0);
    setIsPlaying(false);
    setIsSourceExpanded(true);
    annotationsRef.current = [];
    setAnnotations([]);
    setEditingAnnotationId(null);
    setSelectedTemplate("");
    setBeforeEdit(null);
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
    writeStoredJson(PENDING_DELETES_STORAGE_KEY, pendingDeletes);
  }, [pendingDeletes]);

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
      if (!active || isHelpOpen) {
        return;
      }

      if (event.defaultPrevented || event.isComposing || document.querySelector("dialog[open]:not(.fullscreen-dialog)"))
        return;
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey) {
        event.preventDefault();
        if (!event.repeat && canSubmitAnnotation) saveAnnotation();
        return;
      }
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
      } else if (event.key === "?") {
        event.preventDefault();
        setIsPlaying(false);
        setIsHelpOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    active,
    canSubmitAnnotation,
    saveAnnotation,
    goToNextImage,
    goToPreviousImage,
    isHelpOpen,
    markEnd,
    markStart,
    toggleSingleImage,
  ]);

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
            <button
              className="button button-ghost"
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setIsHelpOpen(true);
              }}
              title="How this app works (?)"
            >
              <HelpCircle size={20} aria-hidden="true" />
              Help
            </button>
            {onOpenDashboard ? (
              <button
                className="button button-ghost"
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  onOpenDashboard();
                }}
                title="Manage settings and dropdowns"
              >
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
            {isSyncingAnnotations ? (
              <button className="button button-secondary" type="button" disabled>
                <RefreshCw size={20} className="sync-spin" aria-hidden="true" />
                Syncing…
              </button>
            ) : failedTotal > 0 ? (
              <button className="button button-danger" type="button" onClick={retrySyncNow}>
                <AlertCircle size={20} aria-hidden="true" />
                Retry sync
                <span className="sync-count-badge" aria-label={`${unsyncedTotal} unsynced`}>
                  {unsyncedTotal}
                </span>
              </button>
            ) : !isOnline && pendingTotal > 0 ? (
              <button className="button button-secondary sync-pill-button offline" type="button" onClick={retrySyncNow}>
                <CloudOff size={20} aria-hidden="true" />
                Offline
                <span className="sync-count-badge" aria-label={`${pendingTotal} unsynced`}>
                  {pendingTotal}
                </span>
              </button>
            ) : !isOnline ? (
              <button className="button button-secondary sync-pill-button offline" type="button" onClick={retrySyncNow}>
                <CloudOff size={20} aria-hidden="true" />
                Offline
              </button>
            ) : pendingTotal > 0 ? (
              <button className="button button-primary" type="button" onClick={retrySyncNow}>
                <RefreshCw size={20} aria-hidden="true" />
                Sync now
                <span className="sync-count-badge" aria-label={`${pendingTotal} unsynced`}>
                  {pendingTotal}
                </span>
              </button>
            ) : (
              <button className="button sync-pill-button synced" type="button" disabled>
                <Check size={20} aria-hidden="true" />
                {progress?.pending ? "Annotations synced" : "Synced"}
              </button>
            )}
          </div>
        </header>

        <main className="workspace-grid">
          <section className="image-column" aria-label="Image review workspace">
            {saved && !images.length && (
              <section className="resume-card" aria-label="Previous session">
                <span className="eyebrow">Continue reviewing</span>
                <strong>
                  {saved.draft.cameraUnit || "Camera not selected"} · {saved.draft.retrievalDate}
                </strong>
                <span>
                  {saved.folder || "Local files"} · {saved.name} · Frame {saved.current + 1} of {saved.total}
                </span>
                <progress value={saved.reviewed} max={saved.total} />
                <span>
                  {saved.reviewed} of {saved.total} reviewed
                </span>
                <div className="review-navigation">
                  <button
                    className="button button-primary"
                    disabled={isLoadingSynology}
                    onClick={() => {
                      if (saved.source === "local") resumeInput.current?.click();
                      else void loadSynologyImages(saved.folder, 0, saved);
                    }}
                  >
                    Resume review
                  </button>
                  {saved.source === "local" && <small>Select the original files to resume.</small>}
                  <input
                    ref={resumeInput}
                    type="file"
                    multiple
                    hidden
                    aria-label="Reselect previous files"
                    onChange={(event) => {
                      if (event.target.files?.length) replaceImages(Array.from(event.target.files), saved);
                      event.target.value = "";
                    }}
                  />
                  <button
                    className="button"
                    disabled={isLoadingSynology}
                    onClick={() => {
                      setSaved(null);
                      localStorage.removeItem(SESSION_KEY);
                      resetForm();
                    }}
                  >
                    Start another session
                  </button>
                </div>
                {syncStatus === "error" && <span role="alert">{syncMessage}</span>}
              </section>
            )}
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
              onLoadSynologyImages={() => void loadSynologyImages()}
            />

            {images.length > 0 && (
              <div className="review-navigation">
                <strong>
                  Frame {currentIndex + 1} of {nasTotal || images.length}
                </strong>
                <progress aria-label="Review coverage" value={reviewedNames.size} max={nasTotal || images.length} />
                <span>{reviewedNames.size} reviewed</span>
                {!!progress?.pending && <a href="#workspace-progress">{progress.pending} progress pending</a>}
                {isLoadingSynology && <span>Indexed {images.length}</span>}
                {interrupted !== null && (
                  <button className="button" onClick={() => void loadSynologyImages(loadedFolder, interrupted)}>
                    Retry indexing
                  </button>
                )}
                <FrameJump
                  images={images}
                  zone={zone}
                  onSelect={(index) => {
                    setIsPlaying(false);
                    setCurrentIndex(index);
                  }}
                />
              </div>
            )}
            {progress && images.length > 0 && (
              <div className="review-actions">
                <button
                  className="button"
                  onClick={markEmpty}
                  disabled={
                    !!editingAnnotation || duplicateNames.size > 0 || !hasBatch(batch) || !draft.reviewerName.trim()
                  }
                  title="Complete session details to record an empty frame or marked range"
                >
                  No activity
                </button>
                {lastEmpty && (
                  <button
                    className="button"
                    title={lastEmpty.start_filename + " – " + lastEmpty.end_filename}
                    onClick={() => progress.change({ table: "review_decisions", row: lastEmpty, remove: true })}
                  >
                    Undo no activity
                  </button>
                )}
                <button
                  className="button"
                  disabled={
                    !!editingAnnotation ||
                    isLoadingSynology ||
                    interrupted !== null ||
                    duplicateNames.size > 0 ||
                    !hasBatch(batch) ||
                    !draft.reviewerName.trim() ||
                    (nasTotal > 0 && images.length !== nasTotal)
                  }
                  title="Confirm the complete set of frames for the progress dashboard"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Use these " +
                          images.length +
                          " files as the COMPLETE inventory for " +
                          draft.cameraLocation +
                          " / " +
                          draft.cameraUnit +
                          " / " +
                          draft.retrievalDate +
                          "? This replaces the previous list. Only filenames are shared.",
                      )
                    ) {
                      if (
                        progress.change({
                          table: "review_inventories",
                          row: {
                            ...batch,
                            filenames: frameNames,
                            reviewer_name: draft.reviewerName,
                            updated_at: new Date().toISOString(),
                          },
                        })
                      ) {
                        setSyncStatus("success");
                        setSyncMessage("Inventory recorded for the progress dashboard.");
                      }
                    }
                  }}
                >
                  Set inventory
                </button>
              </div>
            )}
            {duplicateNames.size > 0 && (
              <div role="alert" className="form-alert">
                Duplicate filenames detected. Load one folder at a time to identify frames reliably.
              </div>
            )}
            <ImageViewer
              images={images}
              currentIndex={currentIndex}
              currentImage={currentImage}
              timeLabel={
                currentCapture.pending
                  ? "Reading timestamp…"
                  : [currentCapture.time, currentCapture.source, zone].filter(Boolean).join(" · ")
              }
              markedStartIndex={markedStartIndex}
              markedEndIndex={markedEndIndex}
              isSingleImage={isSingleImage}
              hasMarkedRange={hasMarkedRange}
              selectedRangeLabel={selectedRangeLabel}
              isPlaying={isPlaying}
              shortcutsDisabled={isHelpOpen || !active}
              onPlayingChange={setIsPlaying}
              onPreviousImage={goToPreviousImage}
              onNextImage={goToNextImage}
              onMarkStart={markStart}
              onMarkEnd={markEnd}
              onToggleSingleImage={toggleSingleImage}
              onResetMarks={resetMarks}
            />

            <ThumbnailStrip
              filter={filter}
              setFilter={setFilter}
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
            recent={recent.filter((label) => templateByLabel.has(label))}
            skipReviewed={skipReviewed}
            onSkipChange={(value) => {
              setSkipReviewed(value);
              writeStoredJson("nest-skip", value);
            }}
            choices={choices}
            categories={categories}
            speciesChoices={speciesChoices}
            selectedTemplate={selectedTemplate}
            draft={draft}
            zone={zone}
            onZoneChange={(value) => {
              setZone(value);
              localStorage.setItem("nest-zone", value);
            }}
            timeHint={
              readingTime
                ? "Reading capture time…"
                : timeWarning(sequenceStartTime, sequenceEndTime) ||
                  (hasMarkedRange
                    ? [
                        manualStart === null ? startCapture.source : "Manual",
                        manualEnd === null ? endCapture.source : "Manual",
                      ].join(" → ")
                    : "")
            }
            sequenceStartTime={sequenceStartTime}
            sequenceEndTime={sequenceEndTime}
            missingFields={missingFields}
            editingAnnotation={editingAnnotation}
            canSubmitAnnotation={canSubmitAnnotation}
            syncStatus={syncStatus}
            syncMessage={syncMessage}
            isOnline={isOnline}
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

        <div id="workspace-progress">
          <ProgressNotice />
        </div>
        <SavedAnnotationsTable
          annotations={annotations}
          visibleAnnotations={visibleAnnotations}
          isOnline={isOnline}
          isSyncing={isSyncingAnnotations}
          pendingCount={pendingTotal}
          failedCount={failedTotal}
          onClearLocalSession={clearLocalSession}
          onExportLocalCsv={exportLocalCsv}
          onUndoLastAnnotation={undoLastAnnotation}
          onRetrySync={retrySyncNow}
          onBeginEditAnnotation={beginEditAnnotation}
          onDeleteAnnotation={deleteAnnotation}
        />
      </div>

      <HelpDialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
    </>
  );
}
