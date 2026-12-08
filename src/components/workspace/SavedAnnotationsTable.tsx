"use client";

import { Download, Pencil, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { formatCategoryLabel, type AnnotationRecord } from "@/lib/annotation-data";
import { compactFileName, type SyncStatus } from "./types";

interface SavedAnnotationsTableProps {
  annotations: AnnotationRecord[];
  recentAnnotations: Array<{ annotation: AnnotationRecord; annotationIndex: number }>;
  syncStatus: SyncStatus;
  onClearLocalSession: () => void;
  onExportLocalCsv: () => void;
  onUndoLastAnnotation: () => void;
  onSyncAnnotations: () => void;
  onBeginEditAnnotation: (annotation: AnnotationRecord, annotationIndex: number) => void;
  onDeleteAnnotation: (annotationIndex: number) => void;
}

export function SavedAnnotationsTable({
  annotations,
  recentAnnotations,
  syncStatus,
  onClearLocalSession,
  onExportLocalCsv,
  onUndoLastAnnotation,
  onSyncAnnotations,
  onBeginEditAnnotation,
  onDeleteAnnotation,
}: SavedAnnotationsTableProps) {
  return (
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
            onClick={onClearLocalSession}
            title="Completely clear workspace session (double confirmation)"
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
          <button className="button button-primary" type="button" onClick={onSyncAnnotations} disabled={!annotations.length || syncStatus === "syncing"}>
            <RefreshCw size={20} aria-hidden="true" />
            Sync annotations
            {annotations.length > 0 ? (
              <span className="sync-count-badge" aria-label={`${annotations.length} unsynced`}>
                {annotations.length}
              </span>
            ) : null}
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
                        onClick={() => onBeginEditAnnotation(annotation, annotationIndex)}
                        aria-label="Edit annotation"
                        title="Edit annotation"
                      >
                        <Pencil size={20} aria-hidden="true" />
                      </button>
                      <button
                        className="icon-button danger"
                        type="button"
                        onClick={() => onDeleteAnnotation(annotationIndex)}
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
  );
}
