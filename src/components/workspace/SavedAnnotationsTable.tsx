"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useReviewProgress } from "../ReviewProgress";
import { Flag, AlertCircle, Check, CloudOff, Download, Pencil, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { formatCategoryLabel, formatQualityLabel } from "@/lib/annotation-data";
import { usePulse } from "@/lib/use-pulse";
import { compactFileName, type SessionAnnotation } from "./types";

interface SavedAnnotationsTableProps {
  annotations: SessionAnnotation[];
  visibleAnnotations: SessionAnnotation[];
  savedRow: { id: string; revision: number } | null;
  csvExportCount?: number;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  onClearLocalSession: () => void;
  onExportLocalCsv: () => void;
  onUndoLastAnnotation: () => void;
  onRetrySync: () => void;
  onBeginEditAnnotation: (annotation: SessionAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
}

export function SavedAnnotationsTable({
  annotations,
  visibleAnnotations,
  savedRow,
  csvExportCount = 0,
  isOnline,
  isSyncing,
  pendingCount,
  failedCount,
  onClearLocalSession,
  onExportLocalCsv,
  onUndoLastAnnotation,
  onRetrySync,
  onBeginEditAnnotation,
  onDeleteAnnotation,
}: SavedAnnotationsTableProps) {
  const progress = useReviewProgress();
  const flaggedIds = useMemo(() => new Set(progress?.flags.map((flag) => flag.id)), [progress?.flags]);
  const unsyncedCount = pendingCount + failedCount;
  const badgeCount = failedCount > 0 ? unsyncedCount : pendingCount;
  const badgeTick = usePulse(badgeCount > 0 ? badgeCount : null, 220);
  const csvExported = usePulse(csvExportCount, 850);
  const syncJustFinished = usePulse(!isSyncing && unsyncedCount === 0, 700);
  const showSavedRow = usePulse(savedRow && `${savedRow.id}:${savedRow.revision}`, 1600);
  const [exitingIds, setExitingIds] = useState<ReadonlySet<string>>(() => new Set());
  const deleteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = deleteTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  function requestDelete(id: string) {
    if (deleteTimersRef.current.has(id)) return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onDeleteAnnotation(id);
      return;
    }
    setExitingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    const timer = setTimeout(() => {
      deleteTimersRef.current.delete(id);
      setExitingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      onDeleteAnnotation(id);
    }, 180);
    deleteTimersRef.current.set(id, timer);
  }

  function handleUndoLast() {
    const last = annotations[annotations.length - 1];
    if (last && visibleAnnotations.some((row) => row.id === last.id)) {
      requestDelete(last.id);
    } else {
      onUndoLastAnnotation();
    }
  }

  return (
    <section className="saved-section" aria-label="Saved annotations">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Current session</span>
          <h2>Saved annotations</h2>
        </div>
        <div className="section-actions">
          <button
            className="button button-danger"
            type="button"
            onClick={onClearLocalSession}
            title="Clear local workspace session view"
          >
            <Trash2 size={20} aria-hidden="true" />
            Reset Session
          </button>
          <button
            className={`button button-secondary${csvExported ? " action-confirmed" : ""}`}
            type="button"
            onClick={onExportLocalCsv}
            disabled={!annotations.length}
          >
            {csvExported ? (
              <Check size={20} className="action-check" aria-hidden="true" />
            ) : (
              <Download size={20} aria-hidden="true" />
            )}
            Export CSV
          </button>
          <button className="button button-ghost" type="button" onClick={handleUndoLast} disabled={!annotations.length}>
            <Undo2 size={20} aria-hidden="true" />
            Undo last
          </button>
          {isSyncing ? (
            <button className="button button-secondary" type="button" disabled>
              <RefreshCw size={20} className="sync-spin" aria-hidden="true" />
              Syncing…
            </button>
          ) : failedCount > 0 ? (
            <button className="button button-danger" type="button" onClick={onRetrySync}>
              <AlertCircle size={20} aria-hidden="true" />
              Retry sync
              <span className={`sync-count-badge${badgeTick ? " tick" : ""}`} aria-label={`${unsyncedCount} unsynced`}>
                {unsyncedCount}
              </span>
            </button>
          ) : !isOnline && pendingCount > 0 ? (
            <button className="button button-secondary sync-pill-button offline" type="button" onClick={onRetrySync}>
              <CloudOff size={20} aria-hidden="true" />
              Queued offline
              <span className={`sync-count-badge${badgeTick ? " tick" : ""}`} aria-label={`${pendingCount} unsynced`}>
                {pendingCount}
              </span>
            </button>
          ) : pendingCount > 0 ? (
            <button className="button button-primary" type="button" onClick={onRetrySync}>
              <RefreshCw size={20} aria-hidden="true" />
              Sync now
              <span className={`sync-count-badge${badgeTick ? " tick" : ""}`} aria-label={`${pendingCount} unsynced`}>
                {pendingCount}
              </span>
            </button>
          ) : (
            <button className={`button sync-pill-button synced${syncJustFinished ? " sync-done" : ""}`} type="button" disabled>
              <Check size={20} aria-hidden="true" />
              All synced
            </button>
          )}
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
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleAnnotations.length ? (
              visibleAnnotations.map((annotation) => {
                const isFlagged = flaggedIds.has(annotation.id);
                return (
                <tr
                  key={annotation.id}
                  className={
                    exitingIds.has(annotation.id)
                      ? "row-exiting"
                      : showSavedRow && savedRow?.id === annotation.id
                        ? "row-saved"
                        : undefined
                  }
                >
                  <td>
                    {annotation.Quality
                      ? `${formatCategoryLabel(annotation.Category)} (${formatQualityLabel(annotation.Quality)})`
                      : annotation.Category !== "empty" && annotation["Is Single Image"] === "true"
                        ? "Single"
                        : formatCategoryLabel(annotation.Category)}
                  </td>
                  <td className="ident">{compactFileName(annotation["Start Filename"], 28)}</td>
                  <td className="ident">{compactFileName(annotation["End Filename"], 28)}</td>
                  <td>{annotation.Species || "—"}</td>
                  <td>{annotation.Age || "—"}</td>
                  <td>{annotation.Banded || "—"}</td>
                  <td>{annotation.Behavior || "—"}</td>
                  <td>{annotation["Reviewer Name"]}</td>
                  <td>
                    {annotation.syncState === "synced" ? (
                      <span className="row-sync-badge synced">Synced</span>
                    ) : annotation.syncState === "syncing" ? (
                      <span className="row-sync-badge syncing">Syncing…</span>
                    ) : annotation.syncState === "error" ? (
                      <span
                        className="row-sync-badge error"
                        title={annotation.syncError || "Sync failed — click Retry sync"}
                      >
                        Failed
                      </span>
                    ) : (
                      <span className="row-sync-badge pending">{!isOnline ? "Offline" : "Pending"}</span>
                    )}
                  </td>
                  <td>
                    <div className="row-actions">
                      {progress && annotation.syncState === "synced" && <button type="button" className="icon-button"
                        aria-label="Request second opinion" title="Request second opinion"
                        aria-pressed={isFlagged}
                        onClick={() => progress.change({table:"review_flags", row:{id:annotation.id, reviewer_name:annotation["Reviewer Name"]},
                          remove:isFlagged})}>
                        <Flag size={18} aria-hidden="true"/>
                      </button>}
                      <button
                        className="icon-button"
                        type="button"
                        onClick={() => onBeginEditAnnotation(annotation)}
                        aria-label="Edit annotation"
                        title="Edit annotation"
                      >
                        <Pencil size={20} aria-hidden="true" />
                      </button>
                      <button
                        className="icon-button danger"
                        type="button"
                        onClick={() => requestDelete(annotation.id)}
                        aria-label="Delete annotation"
                        title="Delete annotation"
                      >
                        <Trash2 size={20} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={10}>No annotations in this session yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
