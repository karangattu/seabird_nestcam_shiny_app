"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { logAuditEvent } from "@/lib/audit-logger";
import type { AnnotationCursor, DbAnnotation } from "@/lib/annotation-queries";
import { formatCategoryLabel, type DynamicChoices } from "@/lib/annotation-data";
import { categoryBadgeClass, downloadAnnotationsCsv } from "./types";

interface AnnotationsQueryState {
  cameraUnit: string;
  cameraLocation: string;
  category: string;
  date: string;
  search: string;
  cursors: Array<AnnotationCursor | null>;
}

interface AnnotationsTabProps {
  annotationsList: DbAnnotation[];
  annotationSearch: string;
  annotationQuery: AnnotationsQueryState;
  hasNextPage: boolean;
  annotationsLoading: boolean;
  exportingAnnotations: boolean;
  choices: DynamicChoices;
  availableCategories: string[];
  adminUser: string;
  onAnnotationSearchChange: (value: string) => void;
  onQueryChange: React.Dispatch<React.SetStateAction<AnnotationsQueryState>>;
  onOpenNewModal: () => void;
  onOpenEditModal: (anno: DbAnnotation) => void;
  onDeleteAnnotation: (id: string) => Promise<void>;
  onExportCsv: () => Promise<void>;
  onRefreshTables: (tables: readonly string[]) => void;
  onFeedback: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
  onClearError: () => void;
}

export function AnnotationsTab({
  annotationsList,
  annotationSearch,
  annotationQuery,
  hasNextPage,
  annotationsLoading,
  exportingAnnotations,
  choices,
  availableCategories,
  adminUser,
  onAnnotationSearchChange,
  onQueryChange,
  onOpenNewModal,
  onOpenEditModal,
  onDeleteAnnotation,
  onExportCsv,
  onRefreshTables,
  onFeedback,
  onError,
  onClearError,
}: AnnotationsTabProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const {
    cameraUnit: filterCameraUnit,
    cameraLocation: filterCameraLocation,
    category: filterCategory,
    date: filterDate,
  } = annotationQuery;

  // Prune selections whenever the visible page changes so invisible rows are never acted upon.
  useEffect(() => {
    const visibleIds = new Set(annotationsList.map((a) => a.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [annotationsList]);

  const selectedRows = useMemo(
    () => annotationsList.filter((anno) => selectedIds.has(anno.id)),
    [annotationsList, selectedIds],
  );

  const allSelected = annotationsList.length > 0 && selectedRows.length === annotationsList.length;
  const someSelected = selectedRows.length > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(annotationsList.map((a) => a.id)));
    }
  }

  function toggleRowSelection(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    if (selectedRows.length === 0 || bulkDeleting) return;
    const ids = selectedRows.map((r) => r.id);
    if (!confirm(`Are you sure you want to delete ${ids.length} selected annotation(s) from the database?`)) {
      return;
    }
    setBulkDeleting(true);
    try {
      onClearError();
      const { error } = await supabase.from("annotations").delete().in("id", ids);
      if (error) throw error;
      await logAuditEvent({
        table_name: "annotations",
        action: "DELETE",
        user_name: adminUser || "Admin",
        summary: `Bulk deleted ${ids.length} annotation(s)`,
        old_data: { count: ids.length, ids, sample: selectedRows[0] },
      });
      setSelectedIds(new Set());
      onFeedback(`Deleted ${ids.length} annotation(s).`);
      onRefreshTables(["annotations", "audit_logs"]);
    } catch (err) {
      onError(err, "Error deleting selected annotations.");
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="admin-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
        <div>
          <h3 style={{ margin: 0 }}>Synced Annotations Database</h3>
          <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "var(--muted)" }}>
            Page {annotationQuery.cursors.length} · {annotationsList.length} annotations shown
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="text"
            placeholder="Search annotations..."
            value={annotationSearch}
            onChange={(e) => onAnnotationSearchChange(e.target.value)}
            style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}
          />
          <select
            value={filterCameraUnit}
            onChange={(e) => onQueryChange((prev) => ({ ...prev, cameraUnit: e.target.value, cursors: [null] }))}
            style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}
          >
            <option value="">All Camera Units</option>
            {choices.cameras.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
          <select
            value={filterCameraLocation}
            onChange={(e) => onQueryChange((prev) => ({ ...prev, cameraLocation: e.target.value, cursors: [null] }))}
            style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}
          >
            <option value="">All Camera Locations</option>
            {choices.locations.map((l) => (
              <option key={l.name} value={l.name}>{l.name}</option>
            ))}
          </select>
          <select
            value={filterCategory}
            onChange={(e) => onQueryChange((prev) => ({ ...prev, category: e.target.value, cursors: [null] }))}
            style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}
          >
            <option value="">All Categories</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>{formatCategoryLabel(cat)}</option>
            ))}
            {!availableCategories.includes("empty") && <option value="empty">Empty</option>}
            <option value="quality">Quality</option>
          </select>
          <label>
            Retrieval date filter
            <input
              type="date"
              value={filterDate}
              onChange={(event) => {
                const date = event.target.value;
                onQueryChange((prev) => ({ ...prev, date, cursors: [null] }));
              }}
            />
          </label>
          <button
            className="button button-primary"
            type="button"
            onClick={onOpenNewModal}
            style={{ padding: "6px 12px", fontSize: "0.85rem" }}
          >
            Add Annotation
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void onExportCsv()}
            disabled={!annotationsList.length || exportingAnnotations || annotationsLoading}
            style={{ padding: "6px 12px", fontSize: "0.85rem" }}
          >
            {exportingAnnotations ? "Exporting…" : "Export CSV"}
          </button>
        </div>
      </div>

      <div className="topbar-actions" aria-label="Annotation pages" style={{ marginBottom: "12px" }}>
        <button
          className="button"
          type="button"
          disabled={annotationQuery.cursors.length === 1 || annotationsLoading}
          onClick={() => onQueryChange((prev) => ({ ...prev, cursors: prev.cursors.slice(0, -1) }))}
        >
          Previous page
        </button>
        <span aria-live="polite">{annotationsLoading ? "Loading annotations…" : `Page ${annotationQuery.cursors.length}`}</span>
        <button
          className="button"
          type="button"
          disabled={!hasNextPage || annotationsLoading}
          onClick={() =>
            onQueryChange((prev) => ({ ...prev, cursors: [...prev.cursors, annotationsList[annotationsList.length - 1]] }))
          }
        >
          Next page
        </button>
      </div>

      {selectedRows.length > 0 && (
        <div className="bulk-action-bar" role="region" aria-label="Bulk annotation actions">
          <strong>{selectedRows.length} selected</strong>
          <div className="bulk-action-buttons">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => downloadAnnotationsCsv(selectedRows, "supabase-annotations-selected")}
              style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.84rem" }}
            >
              Export Selected CSV
            </button>
            <button
              className="button button-danger"
              type="button"
              disabled={bulkDeleting}
              onClick={() => void handleBulkDelete()}
              style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.84rem" }}
            >
              {bulkDeleting ? "Deleting…" : `Delete Selected (${selectedRows.length})`}
            </button>
            <button
              className="button"
              type="button"
              onClick={() => setSelectedIds(new Set())}
              style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.84rem" }}
            >
              Clear selection
            </button>
          </div>
        </div>
      )}

      <div className="table-wrap" style={{ maxHeight: "550px", overflowY: "auto" }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th style={{ width: "40px" }}>
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  disabled={annotationsList.length === 0}
                  aria-label="Select all annotations on this page"
                />
              </th>
              <th>Image / Sequence</th>
              <th>Location & Unit</th>
              <th>Date</th>
              <th>Category / Quality</th>
              <th>Species</th>
              <th>Age</th>
              <th>Banded</th>
              <th>Behavior</th>
              <th>Reviewer</th>
              <th>Notes</th>
              <th style={{ width: "130px", textAlign: "right" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {annotationsList.map((anno) => (
              <tr key={anno.id}>
                <td>
                  <input
                    type="checkbox"
                    checked={selectedIds.has(anno.id)}
                    onChange={() => toggleRowSelection(anno.id)}
                    aria-label={`Select annotation ${anno.start_filename}`}
                  />
                </td>
                <td className="ident">
                  <strong>{anno.start_filename}</strong>
                  {anno.is_single_image === "false" && anno.end_filename !== anno.start_filename && (
                    <span style={{ color: "var(--muted)", fontSize: "0.8rem", display: "block" }}>
                      &rarr; {anno.end_filename}
                    </span>
                  )}
                </td>
                <td className="ident">{anno.camera_location} / {anno.camera_unit}</td>
                <td>{anno.retrieval_date}</td>
                <td>
                  <span className={`pill-badge ${categoryBadgeClass(anno.category || "quality")}`}>
                    {formatCategoryLabel(anno.category || "quality")}
                  </span>
                  {anno.quality ? (
                    <span className="pill-badge quality" style={{ marginLeft: "4px" }}>
                      {anno.quality}
                    </span>
                  ) : null}
                </td>
                <td>{anno.species || "—"}</td>
                <td>{anno.age || "—"}</td>
                <td>{anno.banded || "—"}</td>
                <td>{anno.behavior || "—"}</td>
                <td>{anno.reviewer_name}</td>
                <td style={{ maxWidth: "200px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={anno.notes || ""}>
                  {anno.notes || "—"}
                </td>
                <td style={{ textAlign: "right" }}>
                  <div className="row-action-links">
                    <button
                      type="button"
                      className="edit-text-button"
                      onClick={() => onOpenEditModal(anno)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="danger-text-button"
                      onClick={() => void onDeleteAnnotation(anno.id)}
                      title="Delete annotation from database"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {annotationsList.length === 0 && (
              <tr>
                <td colSpan={12} style={{ textAlign: "center", color: "var(--muted)", padding: "24px" }}>
                  No annotations found in the database. Annotate images in the workspace or click Add Annotation.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
