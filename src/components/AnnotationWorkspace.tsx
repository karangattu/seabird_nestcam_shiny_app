"use client";

import { AlertCircle, Check, CloudOff, Download, HelpCircle, MonitorDown, RefreshCw, Settings } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fetchChoiceTable, type ChoiceTable } from "@/lib/choices";
import { fetchReviewedMarkers } from "@/lib/annotation-queries";
import { CHOICE_TABLES, subscribeToDatabaseChanges } from "@/lib/realtime";
import { logAuditEvent } from "@/lib/audit-logger";
import {
  buildQualityOptions,
  buildSpeciesCodeMap,
  type DynamicChoices,
  fallbackChoices,
} from "@/lib/annotation-data";
import {
  clearFieldDefaults,
  DEFAULT_FIELD_RULES,
  readFieldDefaults,
  resolveFieldDefaults,
  writeFieldDefaults,
} from "@/lib/annotation-defaults";
import { AppLogo } from "@/components/AppLogo";
import { HelpDialog } from "@/components/HelpDialog";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AnnotationForm } from "@/components/workspace/AnnotationForm";
import { BulkEmptyDialog } from "@/components/workspace/BulkEmptyDialog";
import { ImageSourcePanel } from "@/components/workspace/ImageSourcePanel";
import {
  readPreference,
  selectionSignature,
  SESSION_KEY,
  TARGET_SPECIES_KEY,
  type ReviewSession,
} from "./workspace/session";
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
  LOCAL_IMPORT_CHUNK_SIZE,
  LOCAL_IMPORT_CHUNK_THRESHOLD,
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
  type ImportProgress,
  type LocalImage,
  type PendingDelete,
  type SessionAnnotation,
  type SyncStatus,
  type SynologyListResponse,
} from "@/components/workspace/types";

import { PETREL_FLIGHT_MS } from "@/components/workspace/GlidingSeabird";
import { usePulse } from "@/lib/use-pulse";
import { cameraZone, useCapture, timeWarning } from "@/lib/capture-time";
import {
  batchKey,
  coveredNames,
  findLatestReviewedResume,
  findNearestUnreviewedIndex,
  findNextUnreviewedAfterRange,
  findNextUnreviewedIndex,
  findPrevUnreviewedIndex,
  hasBatch,
  indexFrames,
  resolveEmptySpecies,
  sameBatch,
  type Batch as MarkerBatch,
  type EmptySequence,
  type Marker,
} from "@/lib/review";

const UPSERT_BATCH_SIZE = 200;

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
  const [targetSpecies, setTargetSpecies] = useState(() => readPreference<string>(TARGET_SPECIES_KEY, ""));
  const [fieldDefaults, setFieldDefaults] = useState(() => readFieldDefaults());
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [draft, setDraft] = useState<AnnotationDraft>(() => readStoredDraft(fieldDefaults));
  const [annotations, setAnnotations] = useState<SessionAnnotation[]>(() => readStoredAnnotations());
  const [pendingDeletes, setPendingDeletes] = useState<PendingDelete[]>(() => readPendingDeletes());
  const [dbAnnotations, setDbAnnotations] = useState<Marker[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [isFlushing, setIsFlushing] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isBulkEmptyOpen, setIsBulkEmptyOpen] = useState(false);
  const [lastBulkEmpty, setLastBulkEmpty] = useState<SessionAnnotation[]>([]);
  const [checkingBulk, setCheckingBulk] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [reviewLoadError, setReviewLoadError] = useState(false);
  const [loadedBatch, setLoadedBatch] = useState<MarkerBatch | null>(null);
  const markerRequest = useRef(0);
  const previousBatchKeyRef = useRef("");
  const [isRefreshingLatest, setIsRefreshingLatest] = useState(false);

  const [savedRow, setSavedRow] = useState<{ id: string; revision: number } | null>(null);
  const [formSaves, setFormSaves] = useState(0);
  const [csvExportCount, setCsvExportCount] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [beforeEdit, setBeforeEdit] = useState<AnnotationDraft | null>(null);
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [synologyFolder, setSynologyFolder] = useState("");
  const [synologyLimit, setSynologyLimit] = useState(300);
  const [nasError, setNasError] = useState("");
  const [isLoadingSynology, setIsLoadingSynology] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const localImportTokenRef = useRef(0);
  const listing = useRef<AbortController | null>(null);
  const [nasTotal, setNasTotal] = useState(0);
  const [loadedFolder, setLoadedFolder] = useState("");
  const [interrupted, setInterrupted] = useState<number | null>(null);
  useEffect(() => () => {
    localImportTokenRef.current++;
    listing.current?.abort();
  }, []);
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
  const refreshDecisions = progress?.refreshDecisions;
  const lastManualEmpty = useMemo(() => {
    for (let i = annotations.length - 1; i >= 0; i--) {
      const item = annotations[i];
      if (item.fromNoActivity && item["Reviewer Name"] === draft.reviewerName && sameBatch(batch, annotationToDbRow(item))) {
        return item;
      }
    }
  }, [annotations, batch, draft.reviewerName]);

  // Versions before 0.5.1 recorded No activity as a separate review decision.
  const lastDecision = useMemo(() => {
    if (!decisions) return undefined;
    let latest: (typeof decisions)[number] | undefined;
    for (const row of decisions) {
      if (!sameBatch(batch, row) || row.reviewer_name !== draft.reviewerName) continue;
      if (!latest || row.created_at.localeCompare(latest.created_at) > 0) latest = row;
    }
    return latest;
  }, [batch, decisions, draft.reviewerName]);
  const allReviewRows = useMemo(() => {
    const rows = new Map(dbAnnotations.map((row) => [row.id, row]));
    for (const item of annotations) {
      if (item.syncState !== "synced" || !isOnline) rows.set(item.id, annotationToDbRow(item));
    }
    for (const item of pendingDeletes) rows.delete(item.id);
    return [...rows.values(), ...(decisions ?? [])];
  }, [annotations, dbAnnotations, pendingDeletes, isOnline, decisions]);
  const reviewedNames = useMemo(
    () => coveredNames(frameNames, batch, allReviewRows),
    [frameNames, batch, allReviewRows],
  );
  const unreviewedIndices = useMemo(() => {
    const result: number[] = [];
    for (let i = 0; i < images.length; i++) {
      if (!reviewedNames.has(images[i].name)) result.push(i);
    }
    return result;
  }, [images, reviewedNames]);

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
    const currentBatchKey = hasBatch(batch) ? batchKey(batch) : "";
    if (!currentBatchKey) {
      ++markerRequest.current;
      previousBatchKeyRef.current = "";
      setDbAnnotations([]);
      setLoadedBatch(null);
      setReviewLoadError(false);
      return;
    }
    if (currentBatchKey !== previousBatchKeyRef.current) {
      ++markerRequest.current;
      previousBatchKeyRef.current = currentBatchKey;
      setDbAnnotations([]);
      setLoadedBatch(null);
      setReviewLoadError(false);
    }
    if (!isOnline) {
      return;
    }
    async function loadDbAnnotations() {
      const request = ++markerRequest.current;
      try {
        const data = await fetchReviewedMarkers(batch);
        if (isMounted && request === markerRequest.current) {
          setDbAnnotations(data);
          setLoadedBatch(batch);
          setReviewLoadError(false);
        }
      } catch (err) {
        if (isMounted && request === markerRequest.current) setReviewLoadError(true);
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

  const isUnreviewedAnchored = filter === "unreviewed" && !editingAnnotationId;
  const noUnreviewed = isUnreviewedAnchored && unreviewedIndices.length === 0;
  const currentImage = noUnreviewed ? null : images[currentIndex] ?? null;
  const incompleteFolder = !!importProgress || interrupted !== null || (nasTotal > 0 && nasTotal !== images.length);
  const isBatchComplete = images.length > 0 && !incompleteFolder && unreviewedIndices.length === 0;
  const celebrateBatch = usePulse(isBatchComplete, PETREL_FLIGHT_MS + 200);
  const coverageReady = loadedBatch === batch && !reviewLoadError && !progress?.loading && !progress?.error;
  const partialRange = useMemo(() => {
    const names = new Set(frameNames);
    return allReviewRows.some(row => sameBatch(batch, row) && names.has(row.start_filename) !== names.has(row.end_filename));
  }, [allReviewRows, batch, frameNames]);

  // Apply the same boundary to direct jumps, restored sessions and realtime updates.
  useEffect(() => {
    if (!isUnreviewedAnchored || !images.length) return;
    const next = findNearestUnreviewedIndex(unreviewedIndices, currentIndex);
    if (next === null) setIsPlaying(false);
    else if (next !== currentIndex) setCurrentIndex(next);
  }, [isUnreviewedAnchored, images.length, currentIndex, unreviewedIndices]);

  const speciesByCode = useMemo(() => buildSpeciesCodeMap(choices.species), [choices.species]);
  const qualityOptions = useMemo(() => buildQualityOptions(choices.qualities), [choices.qualities]);
  const resolvedDefaults = useMemo(
    () => resolveFieldDefaults(choices, fieldDefaults),
    [choices, fieldDefaults],
  );

  const templateByLabel = useMemo(() => {
    const map = new Map<string, (typeof choices.templates)[number]>();
    for (const template of choices.templates) {
      map.set(template.label, template);
    }
    return map;
  }, [choices.templates]);

  const template = templateByLabel.get(selectedTemplate);
  const matchesTemplate = template && template.species === draft.species && template.age === draft.age &&
    template.behavior === draft.behavior && template.banded === draft.banded;

  const activeTargetSpecies = !editingAnnotationId && targetSpecies && speciesByCode.has(targetSpecies) ? targetSpecies : "";
  const filteredTemplates = useMemo(
    () =>
      activeTargetSpecies
        ? choices.templates.filter((template) => template.species === activeTargetSpecies)
        : choices.templates,
    [activeTargetSpecies, choices.templates],
  );
  const filteredTemplateLabels = useMemo(
    () => new Set(filteredTemplates.map((template) => template.label)),
    [filteredTemplates],
  );
  const recentVisible = useMemo(
    () => recent.filter((label) => filteredTemplateLabels.has(label)),
    [filteredTemplateLabels, recent],
  );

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
    if (!editingAnnotationId && categories.length > 0 && !categories.includes(draft.category)) {
      setDraft((prev) => ({ ...prev, category: categories[0] }));
    }
  }, [categories, draft.category, editingAnnotationId]);

  useEffect(() => {
    if (!activeTargetSpecies || editingAnnotationId !== null) return;
    const matched = speciesByCode.get(activeTargetSpecies);
    if (!matched) return;
    setDraft((prev) => {
      if (prev.species === matched.species_code && prev.category === matched.category) return prev;
      return { ...prev, species: matched.species_code, category: matched.category };
    });
  }, [activeTargetSpecies, draft.species, editingAnnotationId, speciesByCode]);

  const speciesChoices = useMemo(() => {
    if (activeTargetSpecies) {
      const matched = speciesByCode.get(activeTargetSpecies);
      return matched ? [matched] : [];
    }
    return choices.species.filter((s) => !draft.category || s.category === draft.category);
  }, [activeTargetSpecies, choices.species, draft.category, speciesByCode]);

  const missingFields = useMemo(() => getMissingFields(draft), [draft]);
  const hasMarkedRange = markedStartIndex !== null && markedEndIndex !== null;
  const crossesReviewed = useMemo(() => {
    if (!isUnreviewedAnchored || markedStartIndex === null || markedEndIndex === null) return false;
    const min = Math.min(markedStartIndex, markedEndIndex);
    const max = Math.max(markedStartIndex, markedEndIndex);
    for (let i = min; i <= max; i++) {
      if (reviewedNames.has(images[i]?.name)) return true;
    }
    return false;
  }, [images, isUnreviewedAnchored, markedEndIndex, markedStartIndex, reviewedNames]);
  const canSave = !!currentImage && hasMarkedRange && !crossesReviewed && missingFields.length === 0;
  const editingAnnotation = useMemo(
    () => (editingAnnotationId === null ? null : (annotations.find((item) => item.id === editingAnnotationId) ?? null)),
    [annotations, editingAnnotationId],
  );
  const canGoPrevious = isUnreviewedAnchored
    ? findPrevUnreviewedIndex(unreviewedIndices, currentIndex) !== null
    : currentIndex > 0;
  const canGoNext = isUnreviewedAnchored
    ? findNextUnreviewedIndex(unreviewedIndices, currentIndex) !== null
    : images.length > 0 && currentIndex < images.length - 1;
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
  const badgeCount = failedTotal > 0 ? unsyncedTotal : pendingTotal;
  const badgeTick = usePulse(badgeCount > 0 ? badgeCount : null, 220);
  const csvExported = usePulse(csvExportCount, 850);
  const syncJustFinished = usePulse(!isSyncingAnnotations && unsyncedTotal === 0, 700);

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
    const sessionImage = images[currentIndex];
    if (!sessionImage) return;
    const session: ReviewSession = {
      folder: loadedFolder,
      source: sessionImage.source,
      current: currentIndex,
      name: sessionImage.name,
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
      targetSpecies,
      editing: editingAnnotationId,
    };
    writeStoredJson(SESSION_KEY, session);
  }, [
    images,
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
    targetSpecies,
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
    if (typeof session.targetSpecies === "string") {
      setTargetSpecies(session.targetSpecies);
      writeStoredJson(TARGET_SPECIES_KEY, session.targetSpecies);
    }
    setEditingAnnotationId(session.editing);
    setBeforeEdit(session.beforeEdit ?? null);
    setSaved(null);
    setSyncStatus("idle");
    setSyncMessage("Review resumed.");
  }, []);

  const cancelImport = useCallback(() => {
    localImportTokenRef.current++;
    listing.current?.abort();
    listing.current = null;
    setIsLoadingSynology(false);
    setImportProgress(null);
    setSyncStatus("idle");
    if (isLoadingSynology && images.length && nasTotal > images.length) setInterrupted(images.length);
    setSyncMessage("Image import cancelled.");
  }, [images.length, isLoadingSynology, nasTotal]);

  const replaceImages = useCallback(
    (files: File[], resume?: ReviewSession) => {
      const token = ++localImportTokenRef.current;
      listing.current?.abort();
      setIsLoadingSynology(false);
      setIsPlaying(false);

      const finishReplace = (nextImages: LocalImage[], nextUrls: string[]) => {
        clearObjectUrls();
        setNasTotal(0);
        setNasError("");
        setInterrupted(null);
        setLastBulkEmpty([]);
        objectUrlsRef.current = nextUrls;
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
      };

      const large = files.length > LOCAL_IMPORT_CHUNK_THRESHOLD;
      const yieldForPaint = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));
      const cancelled = () => token !== localImportTokenRef.current || !isMountedRef.current;
      setImportProgress(large ? {
        source: "local", loaded: 0, total: files.length, label: "Reading local files…",
      } : null);

      void (async () => {
        const nextUrls: string[] = [];
        const nextImages: LocalImage[] = [];
        try {
          if (large) await yieldForPaint();
          if (cancelled()) return;
          const sorted = files.filter(isImageFile).sort((a, b) => a.name.localeCompare(b.name));
          if (!resume && files.length > 0 && sorted.length === 0) {
            setSyncStatus("error");
            setSyncMessage("No supported image files found (JPG, PNG, or WebP).");
            return;
          }
          if (resume && (sorted.length !== resume.total || selectionSignature(sorted) !== resume.signature)) {
            setSyncStatus("error");
            setSyncMessage("The files differ from your saved session. Select the original files to resume.");
            return;
          }
          for (let i = 0; i < sorted.length; i++) {
            const file = sorted[i];
            const url = URL.createObjectURL(file);
            nextUrls.push(url);
            nextImages.push({
              id: `${file.name}-${file.size}-${file.lastModified}-${i}`,
              name: file.name, url, size: file.size, file, lastModified: file.lastModified, source: "local",
            });
            if (large && nextImages.length % LOCAL_IMPORT_CHUNK_SIZE === 0) {
              setImportProgress({
                source: "local", loaded: nextImages.length, total: sorted.length, label: "Loading local images…",
              });
              await yieldForPaint();
              if (cancelled()) {
                nextUrls.forEach(url => URL.revokeObjectURL(url));
                return;
              }
            }
          }
          finishReplace(nextImages, nextUrls);
          if (large && !resume) {
            setSyncStatus("success");
            setSyncMessage(`Loaded ${nextImages.length.toLocaleString()} local images.`);
          }
        } catch {
          nextUrls.forEach(url => URL.revokeObjectURL(url));
          setSyncStatus("error");
          setSyncMessage("Could not open the local files. Check the folder connection and retry.");
        } finally {
          if (token === localImportTokenRef.current && isMountedRef.current) {
            setImportProgress(null);
          }
        }
      })();
    },
    [beforeEdit, clearObjectUrls, resetMarks, restore],
  );

  const handleFilterChange = useCallback(
    (nextFilter: ReviewSession["filter"]) => {
      setFilter(nextFilter);
      if (nextFilter === "unreviewed" && images[currentIndex] && reviewedNames.has(images[currentIndex].name)) {
        const nearest = findNearestUnreviewedIndex(unreviewedIndices, currentIndex);
        if (nearest !== null) {
          setIsPlaying(false);
          setCurrentIndex(nearest);
        }
      }
    },
    [currentIndex, images, reviewedNames, unreviewedIndices],
  );

  const goToPreviousImage = useCallback(() => {
    setCurrentIndex((previousIndex) => {
      if (filter === "unreviewed" && !editingAnnotationIdRef.current) {
        return findPrevUnreviewedIndex(unreviewedIndices, previousIndex) ?? previousIndex;
      }
      return Math.max(0, previousIndex - 1);
    });
  }, [filter, unreviewedIndices]);

  const goToNextImage = useCallback(() => {
    setCurrentIndex((previousIndex) => {
      if (filter === "unreviewed" && !editingAnnotationIdRef.current) {
        return findNextUnreviewedIndex(unreviewedIndices, previousIndex) ?? previousIndex;
      }
      return Math.max(0, Math.min(images.length - 1, previousIndex + 1));
    });
  }, [filter, images.length, unreviewedIndices]);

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
      localImportTokenRef.current++;
      listing.current?.abort();
      const controller = new AbortController();
      listing.current = controller;
      setNasError("");
      setIsLoadingSynology(true);
      setInterrupted(null);
      setIsPlaying(false);
      setImportProgress({
        source: "synology",
        loaded: offset ? images.length : 0,
        total: offset ? nasTotal : 0,
        label: "Loading NAS images…",
      });
      const seen = new Set(offset ? images.map((image) => image.path) : []);
      let expected = offset ? nasTotal : 0;
      try {
        const safeLimit = Math.min(2000, Math.max(1, Math.trunc(synologyLimit) || 300));
        for (;;) {
          const params = new URLSearchParams({ folder, limit: String(safeLimit), offset: String(offset) });
          const response = await fetch("/api/synology/list?" + params, {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
          });
          const result = (await response.json()) as SynologyListResponse;
          if (controller.signal.aborted) return;
          if (!response.ok || !result.configured)
            throw new Error([result.message || "Synology is unavailable. Check the server settings.", ...(result.workarounds ?? [])].join(" "));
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
          setImportProgress({
            source: "synology",
            loaded: seen.size,
            total,
            label: "Loading NAS images…",
          });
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
              setLastBulkEmpty([]);
              setImages(restoring);
              setSynologyFolder(folder);
              setLoadedFolder(folder);
              setNasTotal(total);
              setIsPlaying(false);
              setIsSourceExpanded(false);
              restore(resume);
            }
          } else if (offset === 0) {
            setLastBulkEmpty([]);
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
        const message = error instanceof Error && error.name !== "TimeoutError" && !(error instanceof SyntaxError)
          ? error.message
          : "Synology took too long to respond. Try a smaller page size, check the VPN or drag files from a mounted folder.";
        setNasError(message);
        setSyncMessage(message);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingSynology(false);
          setImportProgress(null);
        }
      }
    },
    [clearObjectUrls, resetMarks, synologyFolder, synologyLimit, images, nasTotal, restore, beforeEdit],
  );

  const [resumeRequest, setResumeRequest] = useState<{ batch: MarkerBatch; first: LocalImage } | null>(null);
  const [resumeMessage, setResumeMessage] = useState("");
  const resumeFromLatestReviewed = useCallback(async () => {
    if (!images.length || !hasBatch(batch) || isRefreshingLatest) return;
    setIsPlaying(false);
    setIsRefreshingLatest(true);
    setResumeMessage("");
    try {
      if (isOnline) {
        const request = ++markerRequest.current;
        const fresh = await fetchReviewedMarkers(batch);
        if (request !== markerRequest.current) {
          setResumeMessage("Reviews changed during refresh. Try Resume latest again.");
          return;
        }
        setDbAnnotations(fresh);
        setLoadedBatch(batch);
        setReviewLoadError(false);
      }
      setResumeRequest({ batch, first: images[0] });
    } catch {
      setReviewLoadError(true);
      setResumeMessage("Could not refresh shared annotations. Check your connection and retry.");
    } finally {
      if (isMountedRef.current) setIsRefreshingLatest(false);
    }
  }, [batch, images, isOnline, isRefreshingLatest]);

  useEffect(() => {
    if (!resumeRequest) return;
    if (resumeRequest.batch !== batch || images[0] !== resumeRequest.first || editingAnnotationId) {
      setResumeRequest(null);
      return;
    }
    const result = findLatestReviewedResume(images, batch, allReviewRows, zone);
    if (isLoadingSynology && (result.status === "not_in_chunk" || result.status === "at_end")) return;
    setResumeRequest(null);
    const prefix = isOnline ? "" : "Offline, using local reviews. ";
    if (result.status === "none") {
      setResumeMessage(prefix + "No saved annotations found for this camera and retrieval yet.");
      return;
    }
    if (result.status === "not_in_chunk") {
      setResumeMessage(prefix + `Latest reviewed photo (${result.latestFilename}) is outside this selection. Load the folder containing it.`);
      return;
    }
    if (result.status === "at_end") {
      if (filter !== "unreviewed" && result.targetIndex !== null) setCurrentIndex(result.targetIndex);
      setResumeMessage(prefix + `No frames after ${result.latestFilename} in this selection.`);
      return;
    }
    let target = result.targetIndex!;
    if (filter === "unreviewed") {
      while (target < images.length && reviewedNames.has(images[target].name)) target++;
      if (target >= images.length) {
        setResumeMessage(prefix + "No later unreviewed frames in this selection.");
        return;
      }
    }
    resetMarks();
    setCurrentIndex(target);
    setResumeMessage(prefix + `Resumed at frame ${target + 1} (after ${result.latestFilename}).`);
  }, [allReviewRows, batch, editingAnnotationId, filter, images, isLoadingSynology, isOnline, resetMarks, resumeRequest, reviewedNames, zone]);

  useEffect(() => setResumeMessage(""), [batch, images[0]]);

  const updateDraft = useCallback((patch: Partial<AnnotationDraft>) => {
    setDraft((previousDraft) => ({ ...previousDraft, ...patch }));
  }, []);

  const handleTargetSpeciesChange = useCallback(
    (speciesCode: string) => {
      if (editingAnnotationId) return;
      setTargetSpecies(speciesCode);
      writeStoredJson(TARGET_SPECIES_KEY, speciesCode);
      if (!speciesCode) return;
      const matched = speciesByCode.get(speciesCode);
      setSelectedTemplate((prev) => {
        const template = templateByLabel.get(prev);
        return template && template.species === speciesCode ? prev : "";
      });
      if (matched) {
        setDraft((prev) => ({
          ...prev,
          ...(prev.species !== speciesCode ? { behavior: "", age: resolvedDefaults.age, banded: resolvedDefaults.banded } : {}),
          category: matched.category,
          species: matched.species_code,
        }));
      }
    },
    [editingAnnotationId, resolvedDefaults, speciesByCode, templateByLabel],
  );

  const handleSaveFieldDefaults = useCallback(() => {
    const next = {
      banded: draft.banded || DEFAULT_FIELD_RULES.banded,
      age: draft.age,
      quality: draft.quality,
    };
    setFieldDefaults(next);
    writeFieldDefaults(next);
    setSyncStatus("success");
    setSyncMessage("Saved field defaults for this browser.");
  }, [draft.age, draft.banded, draft.quality]);

  const handleResetFieldDefaults = useCallback(() => {
    clearFieldDefaults();
    setFieldDefaults({ ...DEFAULT_FIELD_RULES });
    if (!editingAnnotationId) {
      setSelectedTemplate("");
      updateDraft(resolveFieldDefaults(choices));
    }
    setSyncStatus("idle");
    setSyncMessage("Reset field defaults (Banded: no).");
  }, [choices, editingAnnotationId, updateDraft]);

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
          let chunkFailed = false;
          for (let start = 0; start < snapshots.length; start += UPSERT_BATCH_SIZE) {
            const chunk = snapshots.slice(start, start + UPSERT_BATCH_SIZE);
            try {
              const { error } = await supabase.from("annotations").upsert(
                chunk.map((snap) => snap.payload),
                { onConflict: "id" },
              );
              if (error) {
                throw new Error(error.message || "Supabase sync failed.");
              }
              for (const snap of chunk) {
                inFlightUpsertIdsRef.current.delete(snap.id);
              }
              const chunkMap = new Map(chunk.map((snap) => [snap.id, snap]));
              const updatedAnnotations = pruneSyncedAnnotations(
                annotationsRef.current.map((item) => {
                  const snap = chunkMap.get(item.id);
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
                  for (const snap of chunk) {
                    if (!deletedIds.has(snap.id)) {
                      nextById.set(snap.id, annotationToDbRow(snap.record));
                    }
                  }
                  return Array.from(nextById.values());
                });
              }

              const creates = chunk.filter((snap) => !snap.hasSynced);
              const updates = chunk.filter((snap) => snap.hasSynced);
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
              chunkFailed = true;
              passHadError = true;
              for (const snap of chunk) {
                inFlightUpsertIdsRef.current.delete(snap.id);
              }
              const chunkMap = new Map(chunk.map((snap) => [snap.id, snap]));
              const message = err instanceof Error ? err.message : "Supabase sync failed.";
              const errored = annotationsRef.current.map((item) => {
                const snap = chunkMap.get(item.id);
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
          if (chunkFailed) {
            for (const snap of snapshots) {
              inFlightUpsertIdsRef.current.delete(snap.id);
            }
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

      // Bound URL length while undoing many Empty sequences.
      for (let start = 0; start < deletesToRun.length; start += 100) {
        const chunk = deletesToRun.slice(start, start + 100);
        const ids = new Set(chunk.map(item => item.id));
        const del = chunk[0];
        try {
          const query = supabase.from("annotations").delete();
          const { error } = await (chunk.length === 1 ? query.eq("id", del.id) : query.in("id", [...ids]));
          if (error) {
            throw new Error(error.message || "Could not delete annotation from Supabase.");
          }

          didDelete = true;
          const remaining = pendingDeletesRef.current.filter((item) => !ids.has(item.id));
          pendingDeletesRef.current = remaining;
          if (isMountedRef.current) {
            setPendingDeletes(remaining);
            setDbAnnotations((prev) => prev.filter((row) => !ids.has(row.id)));
          }

          void logAuditEvent({
            table_name: "annotations",
            action: "DELETE",
            record_id: chunk.length === 1 ? del.id : null,
            user_name: del.reviewerName || "Unknown",
            old_data: chunk.length === 1 ? del.oldData : { rows: chunk.map(item => item.oldData) },
            summary: chunk.length === 1
              ? `Deleted annotation ${del.startFilename} to ${del.endFilename}`
              : `Deleted ${chunk.length} annotations`,
          });
        } catch (err) {
          passHadError = true;
          const message = err instanceof Error ? err.message : "Delete sync failed.";
          const updatedDeletes = pendingDeletesRef.current.map((item) =>
            ids.has(item.id) ? { ...item, syncState: "error" as const, syncError: message } : item,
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
    if (!isOnline) return;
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

    if (isEdit) setLastBulkEmpty(previous => previous.filter(item => item.id !== record.id));
    const nextAnnotations = isEdit
      ? annotationsRef.current.map((annotation) => (annotation.id === record.id ? record : annotation))
      : [...annotationsRef.current, record];
    annotationsRef.current = nextAnnotations;
    setAnnotations(nextAnnotations);
    setSavedRow({ id: record.id, revision: record.revision });
    setFormSaves((count) => count + 1);

    if (isOnline) {
      setSyncStatus("syncing");
      setSyncMessage(isEdit ? "Saved locally — updating Supabase…" : "Saved locally — syncing to Supabase…");
    } else {
      setSyncStatus("success");
      setSyncMessage("Saved locally (offline). Will sync automatically when back online.");
    }

    setEditingAnnotationId(null);
    setSelectedTemplate("");
    if (beforeEdit) {
      setDraft(beforeEdit);
    } else {
      const targetMatched = activeTargetSpecies ? speciesByCode.get(activeTargetSpecies) : undefined;
      updateDraft({
        notes: "",
        banded: resolvedDefaults.banded,
        age: resolvedDefaults.age,
        ...(targetMatched ? { species: targetMatched.species_code, category: targetMatched.category } : {}),
      });
    }
    setBeforeEdit(null);
    resetMarks();
    if (markedEndIndex !== null && images.length) {
      setIsPlaying(false);
      if (!isEdit && markedStartIndex !== null && (filter === "unreviewed" || skipReviewed)) {
        const nextReviewed = new Set(reviewedNames);
        const minBound = Math.min(markedStartIndex, markedEndIndex);
        const maxBound = Math.max(markedStartIndex, markedEndIndex);
        for (let i = minBound; i <= maxBound; i++) nextReviewed.add(images[i].name);
        const next = findNextUnreviewedAfterRange(images, nextReviewed, markedStartIndex, markedEndIndex, {
          wrap: filter !== "unreviewed",
        });
        if (next !== null) {
          setCurrentIndex(next);
        } else {
          setSyncMessage("All loaded frames have been reviewed.");
        }
      } else {
        setCurrentIndex(Math.min(images.length - 1, markedEndIndex + 1));
      }
    }
  }, [
    activeTargetSpecies,
    annotations,
    beforeEdit,
    duplicateNames,
    filter,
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
    resolvedDefaults,
    speciesByCode,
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
      setLastBulkEmpty(previous => previous.filter(item => item.id !== id));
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

  const saveEmptySequences = useCallback(
    (
      sequences: EmptySequence[],
      options: Pick<AnnotationDraft, "quality" | "notes">,
      source: "manual" | "bulk",
    ) => {
      const { category, speciesCode } = resolveEmptySpecies(choices.species);
      const noteText = options.notes.trim();
      const created: SessionAnnotation[] = sequences.map((seq) => ({
        id: createUuid(),
        ...(source === "manual" ? { fromNoActivity: true } : {}),
        syncState: "pending",
        hasSynced: false,
        revision: 1,
        "Start Filename": seq.startFilename,
        "End Filename": seq.endFilename,
        "Camera Location": draft.cameraLocation,
        "Camera Unit": draft.cameraUnit,
        "Retrieval Date": draft.retrievalDate,
        Category: category,
        Species: speciesCode,
        Age: "",
        Banded: "",
        Behavior: "",
        Quality: options.quality,
        "Sequence Start Time": seq.startTime,
        "Sequence End Time": seq.endTime,
        "Is Single Image": String(seq.isSingleImage),
        "Reviewer Name": draft.reviewerName,
        Notes: noteText,
      }));
      const nextAnnotations = [...annotationsRef.current, ...created];
      if (!writeStoredJson(ANNOTATIONS_STORAGE_KEY, nextAnnotations)) {
        return null;
      }
      annotationsRef.current = nextAnnotations;
      setAnnotations(nextAnnotations);
      return created;
    },
    [choices.species, draft],
  );

  const waitingForTime = hasMarkedRange ? readingTime : currentCapture.pending;
  const waitingForReviews = isOnline && ((loadedBatch !== batch && !reviewLoadError) || progress?.loading);
  const sessionReady = hasBatch(batch) && !!draft.reviewerName.trim();
  const canMarkEmpty = !!currentImage && !editingAnnotation && !duplicateNames.size && sessionReady &&
    !waitingForTime && !waitingForReviews && !partialRange;

  function markEmpty() {
    if (!canMarkEmpty) return;
    const start = markedStartIndex ?? currentIndex;
    const end = markedEndIndex ?? currentIndex;
    if ((markedStartIndex === null) !== (markedEndIndex === null) || end < start) {
      setSyncStatus("error");
      setSyncMessage("Mark both ends in order, or clear the marks to review one frame.");
      return;
    }
    for (let i = start; i <= end; i++) {
      if (reviewedNames.has(images[i].name)) {
        setSyncStatus("error");
        setSyncMessage("This range includes reviewed frames. Select only unreviewed frames.");
        return;
      }
    }
    const count = end - start + 1;
    if (count > 1 && !window.confirm(`Save one Empty annotation for these ${count} frames?`)) return;
    const sequence: EmptySequence = {
      startIndex: start,
      endIndex: end,
      startFilename: images[start].name,
      endFilename: images[end].name,
      startTime: hasMarkedRange ? sequenceStartTime : currentCapture.time,
      endTime: hasMarkedRange ? sequenceEndTime : currentCapture.time,
      isSingleImage: start === end,
      count,
    };
    const created = saveEmptySequences([sequence], draft, "manual");
    if (!created) {
      setSyncStatus("error");
      setSyncMessage("Could not save the Empty annotation. Free up local storage and try again.");
      return;
    }
    setSavedRow({ id: created[0].id, revision: created[0].revision });
    if (draft.notes) updateDraft({ notes: "" });
    setIsPlaying(false);
    resetMarks();
    if (filter === "unreviewed" || skipReviewed) {
      const nextReviewed = new Set(reviewedNames);
      for (let i = start; i <= end; i++) nextReviewed.add(images[i].name);
      const next = findNextUnreviewedAfterRange(images, nextReviewed, start, end, {
        wrap: filter !== "unreviewed",
      });
      if (next !== null) setCurrentIndex(next);
    } else {
      setCurrentIndex(Math.min(end + 1, images.length - 1));
    }
    setSyncStatus(isOnline ? "syncing" : "success");
    setSyncMessage(isOnline ? "Saved Empty annotation. Syncing…" : "Saved Empty annotation offline. Will sync when back online.");
  }

  const handleBulkEmptyConfirm = useCallback(
    async (sequences: EmptySequence[], options: { quality: string; notes: string; gapMinutes: number }) => {
      if (!isOnline || !sequences.length || !hasBatch(batch) || !draft.reviewerName.trim() || checkingBulk || incompleteFolder) return;
      setCheckingBulk(true);
      setBulkError("");
      try {
        // The preview can stay open while other reviewers work. Recheck the
        // batch before creating records, including pending changes on this device.
        const request = ++markerRequest.current;
        const [fresh, freshDecisions] = await Promise.all([fetchReviewedMarkers(batch), refreshDecisions?.()]);
        if (!isMountedRef.current) return;
        if (request !== markerRequest.current) {
          setBulkError("Reviews changed. Check the updated preview and try again.");
          return;
        }
        setDbAnnotations(fresh);
        setLoadedBatch(batch);
        setReviewLoadError(false);
        const rows = new Map(fresh.map(row => [row.id, row]));
        for (const item of annotationsRef.current) {
          if (item.syncState !== "synced") rows.set(item.id, annotationToDbRow(item));
        }
        for (const item of pendingDeletesRef.current) rows.delete(item.id);
        const combined = [...rows.values(), ...(freshDecisions ?? [])];
        const names = new Set(frameNames);
        if (combined.some(row => sameBatch(batch, row) && names.has(row.start_filename) !== names.has(row.end_filename))) {
          setBulkError("A saved range extends beyond this selection. Load the complete folder first.");
          return;
        }
        const refreshed = coveredNames(frameNames, batch, combined);
        if (refreshed.size !== reviewedNames.size || [...refreshed].some(name => !reviewedNames.has(name))) {
          setBulkError("Reviews changed. Check the updated preview and try again.");
          return;
        }
      } catch {
        setBulkError("Could not verify shared reviews. Check your connection and try again.");
        return;
      } finally {
        setCheckingBulk(false);
      }
      const created = saveEmptySequences(sequences, options, "bulk");
      if (!created) {
        setBulkError("Not enough local storage. Free space or select fewer images and retry. No changes were made.");
        return;
      }
      setLastBulkEmpty(created);
      setIsBulkEmptyOpen(false);
      setIsPlaying(false);
      resetMarks();
      const totalFrames = sequences.reduce((sum, seq) => sum + seq.count, 0);
      setSyncStatus("syncing");
      setSyncMessage(`Tagged ${totalFrames} frame(s) in ${created.length} Empty sequence(s) — syncing…`);
    },
    [
      batch, checkingBulk, refreshDecisions, draft.reviewerName, frameNames,
      incompleteFolder, isOnline, resetMarks, reviewedNames, saveEmptySequences,
    ],
  );

  const undoBulkEmpty = useCallback(() => {
    if (!lastBulkEmpty.length) return;
    // Synced rows leave the session table after 50 entries. Retain the original
    // bulk records so undo also deletes those pruned rows from the database.
    const ids = new Set(lastBulkEmpty.map(item => item.id));
    const local = new Map(annotationsRef.current.map(item => [item.id, item]));
    const removed = lastBulkEmpty.map(item => local.get(item.id) ?? { ...item, hasSynced: true });
    const remaining = annotationsRef.current.filter((item) => !ids.has(item.id));
    annotationsRef.current = remaining;
    setAnnotations(remaining);
    setLastBulkEmpty([]);

    if (editingAnnotationIdRef.current && ids.has(editingAnnotationIdRef.current)) {
      cancelEditAnnotation();
    }

    const syncedToDelete = removed.filter((item) => item.hasSynced || inFlightUpsertIdsRef.current.has(item.id));
    if (syncedToDelete.length) {
      const existingIds = new Set(pendingDeletesRef.current.map((item) => item.id));
      const addedDeletes: PendingDelete[] = syncedToDelete
        .filter((item) => !existingIds.has(item.id))
        .map((item) => ({
          id: item.id,
          startFilename: item["Start Filename"],
          endFilename: item["End Filename"],
          reviewerName: item["Reviewer Name"],
          oldData: annotationToDbRow(item),
          syncState: "pending",
        }));
      const nextDeletes = [...pendingDeletesRef.current, ...addedDeletes];
      pendingDeletesRef.current = nextDeletes;
      setPendingDeletes(nextDeletes);
      const removedIds = new Set(syncedToDelete.map((item) => item.id));
      setDbAnnotations((prev) => prev.filter((row) => !removedIds.has(row.id)));
      if (isFlushingRef.current) needsAnotherPassRef.current = true;
    }

    setSyncStatus("success");
    setSyncMessage(`Removed ${removed.length} bulk-tagged Empty sequence(s).`);
  }, [cancelEditAnnotation, lastBulkEmpty]);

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
    const targetMatched = activeTargetSpecies ? speciesByCode.get(activeTargetSpecies) : undefined;
    updateDraft({
      ...(targetMatched ? { category: targetMatched.category, species: targetMatched.species_code } : { species: "" }),
      age: resolvedDefaults.age,
      banded: resolvedDefaults.banded,
      behavior: "",
      quality: resolvedDefaults.quality,
      notes: "",
    });
    setEditingAnnotationId(null);
    setSyncStatus("idle");
    setSyncMessage("Form fields cleared.");
  }, [activeTargetSpecies, beforeEdit, resetMarks, resolvedDefaults, speciesByCode, updateDraft]);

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
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setCsvExportCount((count) => count + 1);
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

    localImportTokenRef.current++;
    listing.current?.abort();
    setIsLoadingSynology(false);
    setNasError("");
    setImportProgress(null);
    setNasTotal(0);
    setInterrupted(null);
    clearObjectUrls();
    setImages([]);
    setSaved(null);
    setLastBulkEmpty([]);
    setLoadedFolder("");
    setFilter("all");
    setResumeMessage("");
    setResumeRequest(null);
    localStorage.removeItem(SESSION_KEY);
    setCurrentIndex(0);
    setIsPlaying(false);
    setIsSourceExpanded(true);
    annotationsRef.current = [];
    setAnnotations([]);
    setEditingAnnotationId(null);
    setSelectedTemplate("");
    setBeforeEdit(null);
    setDraft(createDefaultDraft(resolvedDefaults));
    resetMarks();
    setSyncStatus("idle");
    setSyncMessage("");
  }, [clearObjectUrls, resetMarks, resolvedDefaults]);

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
      if (!active || isHelpOpen || isBulkEmptyOpen) {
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
    isBulkEmptyOpen,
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
              className={`button button-secondary${csvExported ? " action-confirmed" : ""}`}
              type="button"
              onClick={exportLocalCsv}
              disabled={!annotations.length}
            >
              {csvExported ? (
                <Check size={20} className="action-check" aria-hidden="true" />
              ) : (
                <Download size={20} aria-hidden="true" />
              )}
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
                <span className={`sync-count-badge${badgeTick ? " tick" : ""}`} aria-label={`${unsyncedTotal} unsynced`}>
                  {unsyncedTotal}
                </span>
              </button>
            ) : !isOnline && pendingTotal > 0 ? (
              <button className="button button-secondary sync-pill-button offline" type="button" onClick={retrySyncNow}>
                <CloudOff size={20} aria-hidden="true" />
                Offline
                <span className={`sync-count-badge${badgeTick ? " tick" : ""}`} aria-label={`${pendingTotal} unsynced`}>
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
                <span className={`sync-count-badge${badgeTick ? " tick" : ""}`} aria-label={`${pendingTotal} unsynced`}>
                  {pendingTotal}
                </span>
              </button>
            ) : (
              <button className={`button sync-pill-button synced${syncJustFinished ? " sync-done" : ""}`} type="button" disabled>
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
                <strong className="ident">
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
                {syncStatus === "error" && <span className="inline-error" role="alert">{syncMessage}</span>}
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
              importProgress={importProgress}
            />

            {nasError && <div className="form-alert form-alert--error" role="alert">{nasError}</div>}
            {importProgress && (
              <div className="import-progress-banner" role="status" aria-live="polite">
                <progress aria-label={importProgress.label} className="loading-spinner loading-spinner--sm" />
                <div className="import-progress-details">
                  <strong>{importProgress.label}</strong>
                  <span>
                    {importProgress.total > 0
                      ? `${importProgress.loaded.toLocaleString()} of ${importProgress.total.toLocaleString()} images`
                      : `Indexed ${importProgress.loaded.toLocaleString()} images…`}
                  </span>
                  {importProgress.total > 0 ? (
                    <progress
                      aria-label="Import progress"
                      value={importProgress.loaded}
                      max={importProgress.total}
                    />
                  ) : (
                    <progress aria-label="Import progress" />
                  )}
                </div>
                <button className="button viewer-control-btn" type="button" onClick={cancelImport}>
                  Cancel
                </button>
              </div>
            )}

            {images.length > 0 && (
              <div className="review-navigation">
                <strong>
                  {noUnreviewed ? "Review complete" : `Frame ${currentIndex + 1} of ${nasTotal || images.length}`}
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
                <button
                  className="button viewer-control-btn"
                  type="button"
                  onClick={() => void resumeFromLatestReviewed()}
                  disabled={!hasBatch(batch) || isRefreshingLatest || !!resumeRequest || !!editingAnnotation || duplicateNames.size > 0}
                  aria-label="Resume from latest reviewed photo"
                  title="Refresh saved annotations and jump to the frame after the latest reviewed photo"
                >
                  <RefreshCw size={14} className={isRefreshingLatest ? "sync-spin" : undefined} aria-hidden="true" />
                  {resumeRequest ? "Waiting for frames…" : "Resume latest"}
                </button>
                {resumeMessage && <span role="status">{resumeMessage}</span>}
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
            {images.length > 0 && (
              <div className="review-actions">
                <button
                  className="button"
                  type="button"
                  onClick={markEmpty}
                  disabled={!canMarkEmpty}
                  title={
                    !sessionReady ? "Complete session details to save an Empty annotation" :
                    waitingForTime ? "Reading capture time…" :
                    waitingForReviews ? "Loading shared reviews…" :
                    partialRange ? "Load the complete folder to resolve saved ranges" :
                    "Save one Empty annotation for this frame or marked range"
                  }
                >
                  No activity
                </button>
                {lastManualEmpty ? (
                  <button
                    className="button"
                    type="button"
                    title={lastManualEmpty["Start Filename"] + " – " + lastManualEmpty["End Filename"]}
                    onClick={() => deleteAnnotation(lastManualEmpty.id)}
                  >
                    Undo no activity
                  </button>
                ) : progress && lastDecision && (
                  <button
                    className="button"
                    type="button"
                    title={lastDecision.start_filename + " – " + lastDecision.end_filename}
                    onClick={() => progress.change({ table: "review_decisions", row: lastDecision, remove: true })}
                  >
                    Undo no activity
                  </button>
                )}
                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    setBulkError("");
                    setIsPlaying(false);
                    setIsBulkEmptyOpen(true);
                  }}
                  disabled={
                    !coverageReady || incompleteFolder || partialRange || !isOnline ||
                    unreviewedIndices.length === 0 ||
                    !!editingAnnotation ||
                    duplicateNames.size > 0 ||
                    !hasBatch(batch) ||
                    !draft.reviewerName.trim()
                  }
                  title={!isOnline || !coverageReady
                    ? "Connect and load shared reviews before bulk tagging"
                    : "Group all remaining unreviewed frames into Empty sequences by time gap"}
                >
                  Bulk tag empty ({unreviewedIndices.length})
                </button>
                {lastBulkEmpty.length > 0 && (
                  <button className="button" type="button" onClick={undoBulkEmpty}>
                    Undo bulk empty
                  </button>
                )}
                {progress && (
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
                )}
              </div>
            )}
            {crossesReviewed && <div role="alert" className="form-alert">This range includes reviewed frames. Mark separate unreviewed sequences.</div>}
            {partialRange && !incompleteFolder && <div role="alert" className="form-alert">Load the complete folder to resolve saved ranges before bulk tagging.</div>}
            {reviewLoadError && hasBatch(batch) && <div role="alert" className="form-alert">Could not verify saved annotations. Use Resume latest to retry before bulk tagging.</div>}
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
              shortcutsDisabled={isHelpOpen || isBulkEmptyOpen || !active}
              canGoPrevious={canGoPrevious}
              canGoNext={canGoNext}
              importProgress={importProgress}
              celebrate={celebrateBatch}
              canSubmitAnnotation={canSubmitAnnotation}
              onSaveAnnotation={saveAnnotation}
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
              setFilter={handleFilterChange}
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
            recent={recentVisible}
            skipReviewed={skipReviewed}
            onSkipChange={(value) => {
              setSkipReviewed(value);
              writeStoredJson("nest-skip", value);
            }}
            choices={choices}
            qualityOptions={qualityOptions}
            filteredTemplates={filteredTemplates}
            targetSpecies={activeTargetSpecies}
            onTargetSpeciesChange={handleTargetSpeciesChange}
            categories={categories}
            speciesChoices={speciesChoices}
            selectedTemplate={matchesTemplate ? selectedTemplate : ""}
            draft={draft}
            zone={zone}
            onZoneChange={(value) => {
              setZone(value);
              try {
                localStorage.setItem("nest-zone", value);
              } catch {
              }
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
            onSaveFieldDefaults={handleSaveFieldDefaults}
            onResetFieldDefaults={handleResetFieldDefaults}
            saveCount={formSaves}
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
          savedRow={savedRow}
          csvExportCount={csvExportCount}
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

      {isBulkEmptyOpen && <BulkEmptyDialog
        open={isBulkEmptyOpen}
        images={images}
        reviewedNames={reviewedNames}
        zone={zone}
        qualityOptions={qualityOptions}
        defaultQuality={draft.quality}
        onConfirm={handleBulkEmptyConfirm}
        saving={checkingBulk}
        error={bulkError}
        onClose={() => { if (!checkingBulk) setIsBulkEmptyOpen(false); }}
      />}
      <HelpDialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
    </>
  );
}
