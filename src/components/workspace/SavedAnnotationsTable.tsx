"use client";

import { useReviewProgress } from "../ReviewProgress";
import { Flag, AlertCircle, Check, CloudOff, Download, Pencil, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { formatCategoryLabel } from "@/lib/annotation-data";
import { usePulse } from "@/lib/use-pulse";
import { compactFileName, type SessionAnnotation } from "./types";

interface SavedAnnotationsTableProps {
  annotations: SessionAnnotation[];
  visibleAnnotations: SessionAnnotation[];
  savedRow: { id: string; revision: number } | null;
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
  const unsyncedCount = pendingCount + failedCount;
  const syncJustFinished = usePulse(!isSyncing && unsyncedCount === 0, 700);
  const showSavedRow = usePulse(savedRow && `${savedRow.id}:${savedRow.revision}`, 1600);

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
          <button className="button button-secondary" type="button" onClick={onExportLocalCsv} disabled={!annotations.length}>
            <Download size={20} aria-hidden="true" />
            Export CSV
          </button>
          <button className="button button-ghost" type="button" onClick={onUndoLastAnnotation} disabled={!annotations.length}>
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
              <span className="sync-count-badge" aria-label={`${unsyncedCount} unsynced`}>
                {unsyncedCount}
              </span>
            </button>
          ) : !isOnline && pendingCount > 0 ? (
            <button className="button button-secondary sync-pill-button offline" type="button" onClick={onRetrySync}>
              <CloudOff size={20} aria-hidden="true" />
              Queued offline
              <span className="sync-count-badge" aria-label={`${pendingCount} unsynced`}>
                {pendingCount}
              </span>
            </button>
          ) : pendingCount > 0 ? (
            <button className="button button-primary" type="button" onClick={onRetrySync}>
              <RefreshCw size={20} aria-hidden="true" />
              Sync now
              <span className="sync-count-badge" aria-label={`${pendingCount} unsynced`}>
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
              visibleAnnotations.map((annotation) => (
                <tr key={annotation.id} className={showSavedRow && savedRow?.id === annotation.id ? "row-saved" : undefined}>
                  <td>
                    {annotation.Quality
                      ? `${formatCategoryLabel(annotation.Category)} (${annotation.Quality})`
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
                        aria-pressed={progress.flags.some(flag => flag.id === annotation.id)}
                        onClick={() => progress.change({table:"review_flags", row:{id:annotation.id, reviewer_name:annotation["Reviewer Name"]},
                          remove:progress.flags.some(flag => flag.id === annotation.id)})}>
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
                        onClick={() => onDeleteAnnotation(annotation.id)}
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
                <td colSpan={10}>No annotations in this session yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
