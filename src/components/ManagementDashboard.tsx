"use client";

import { HelpCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fetchChoiceTable, type ChoiceTable } from "@/lib/choices";
import { fetchAnnotationPage, type AnnotationCursor, type DbAnnotation } from "@/lib/annotation-queries";
import { CHOICE_TABLES, subscribeToDatabaseChanges } from "@/lib/realtime";
import {
  buildSpeciesCodeMap,
  type DynamicChoices,
  fallbackChoices,
} from "@/lib/annotation-data";
import { logAuditEvent, type AuditLogRecord } from "@/lib/audit-logger";
import { AppLogo } from "@/components/AppLogo";
import type { EditableListItem } from "@/components/EditableListCard";
import { HelpDialog } from "@/components/HelpDialog";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AnnotationFormModal } from "@/components/dashboard/AnnotationFormModal";
import { ProgressTab } from "./dashboard/ProgressTab";
import { AnnotationsTab } from "@/components/dashboard/AnnotationsTab";
import { AuditTrailTab } from "@/components/dashboard/AuditTrailTab";
import { DropdownsTab } from "@/components/dashboard/DropdownsTab";
import { SpeciesBehaviorsTab } from "@/components/dashboard/SpeciesBehaviorsTab";
import { TemplatesTab } from "@/components/dashboard/TemplatesTab";
import { isTypingTarget } from "@/components/workspace/types";
import {
  annotationToForm,
  createEmptyAnnotationForm,
  downloadAnnotationsCsv,
  type ActiveTab,
  type AnnotationFormState,
} from "@/components/dashboard/types";

interface ManagementDashboardProps {
  onBack: () => void;
}

export function ManagementDashboard({ onBack }: ManagementDashboardProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("dropdowns");
  const [choices, setChoices] = useState<DynamicChoices>(fallbackChoices);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const [adminUser, setAdminUser] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("kesrp_admin_user") || "";
    }
    return "";
  });

  const [annotationsList, setAnnotationsList] = useState<DbAnnotation[]>([]);
  const [annotationSearch, setAnnotationSearch] = useState("");
  const [annotationQuery, setAnnotationQuery] = useState({
    cameraUnit: "",
    cameraLocation: "",
    category: "",
    date: "",
    search: "",
    cursors: [null] as Array<AnnotationCursor | null>,
  });
  const [hasNextPage, setHasNextPage] = useState(false);
  const [annotationsLoading, setAnnotationsLoading] = useState(false);
  const [exportingAnnotations, setExportingAnnotations] = useState(false);
  const [annotationModalOpen, setAnnotationModalOpen] = useState(false);
  const [annotationForm, setAnnotationForm] = useState<AnnotationFormState>(createEmptyAnnotationForm());
  const [savingAnnotation, setSavingAnnotation] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const isMountedRef = useRef(true);
  const tableRequests = useRef<Record<string, number>>({});
  const annotationRequest = useRef(0);
  const feedbackTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  function handleSetAdminUser(name: string) {
    setAdminUser(name);
    if (typeof window !== "undefined") {
      localStorage.setItem("kesrp_admin_user", name);
    }
  }

  const speciesByCode = useMemo(() => buildSpeciesCodeMap(choices.species), [choices.species]);

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const s of choices.species) {
      if (s.category) cats.add(s.category);
    }
    return Array.from(cats).sort();
  }, [choices.species]);

  const loadAnnotations = useCallback(async () => {
    const request = ++annotationRequest.current;
    setAnnotationsLoading(true);
    try {
      const page = await fetchAnnotationPage(annotationQuery, annotationQuery.cursors.at(-1));
      if (!isMountedRef.current || request !== annotationRequest.current) return;
      setAnnotationsList(page.rows);
      setHasNextPage(page.hasNext);
      if (!page.rows.length && annotationQuery.cursors.length > 1) {
        setAnnotationQuery((prev) => ({ ...prev, cursors: prev.cursors.slice(0, -1) }));
      }
    } catch (err: any) {
      if (isMountedRef.current && request === annotationRequest.current) setError(err.message || "Could not load annotations.");
    } finally {
      if (isMountedRef.current && request === annotationRequest.current) setAnnotationsLoading(false);
    }
  }, [annotationQuery]);

  const loadAnnotationsRef = useRef(loadAnnotations);
  loadAnnotationsRef.current = loadAnnotations;

  useEffect(() => {
    void loadAnnotations();
  }, [loadAnnotations]);

  useEffect(() => {
    const timer = setTimeout(
      () =>
        setAnnotationQuery((prev) =>
          prev.search === annotationSearch ? prev : { ...prev, search: annotationSearch, cursors: [null] },
        ),
      200,
    );
    return () => clearTimeout(timer);
  }, [annotationSearch]);

  const loadAllData = useCallback(async (showLoading = true, tables: readonly string[] = [...CHOICE_TABLES, "annotations", "audit_logs"]) => {
    if (showLoading) {
      setLoading(true);
      setError("");
    }
    await Promise.all(
      tables.map(async (table) => {
        if (table === "annotations") return loadAnnotationsRef.current();
        const request = (tableRequests.current[table] ?? 0) + 1;
        tableRequests.current[table] = request;
        try {
          if (table === "audit_logs") {
            const { data, error } = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(250);
            if (error) throw error;
            if (isMountedRef.current && request === tableRequests.current[table]) setAuditLogs(data ?? []);
          } else {
            const patch = await fetchChoiceTable(table as ChoiceTable);
            if (isMountedRef.current && request === tableRequests.current[table]) setChoices((prev) => ({ ...prev, ...patch }));
          }
        } catch (err: any) {
          if (isMountedRef.current && request === tableRequests.current[table]) setError(err.message || "Could not load shared lists.");
        }
      }),
    );
    if (isMountedRef.current && showLoading) setLoading(false);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadAllData(true, [...CHOICE_TABLES, "audit_logs"]);
    const unsubscribe = subscribeToDatabaseChanges("management-realtime", [...CHOICE_TABLES, "annotations", "audit_logs"], (tables) => {
      void loadAllData(false, tables);
    });
    return () => {
      isMountedRef.current = false;
      annotationRequest.current++;
      unsubscribe();
      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    };
  }, [loadAllData]);

  const showFeedback = useCallback((msg: string) => {
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    setActionMessage(msg);
    feedbackTimeoutRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setActionMessage("");
      }
    }, 3500);
  }, []);

  const reportError = useCallback((err: unknown, fallback: string) => {
    const message = err instanceof Error ? err.message : (err as { message?: string })?.message || fallback;
    setError(message);
  }, []);

  const clearError = useCallback(() => setError(""), []);

  const refreshTables = useCallback((tables: readonly string[]) => {
    void loadAllData(false, tables);
  }, [loadAllData]);

  async function updateLookupItem(table: ChoiceTable, column: string, item: EditableListItem, nextValue: string, label: string) {
    try {
      setError("");
      const baseQuery = supabase.from(table).update({ [column]: nextValue });
      const { error } = item.id ? await baseQuery.eq("id", item.id) : await baseQuery.eq(column, item.value);
      if (error) throw error;
      await logAuditEvent({
        table_name: table,
        action: "UPDATE",
        record_id: item.id,
        user_name: adminUser || "Admin",
        summary: `Updated ${label} "${item.value}" to "${nextValue}"`,
        old_data: { [column]: item.value },
        new_data: { [column]: nextValue },
      });
      showFeedback(`${label} updated to "${nextValue}".`);
      void loadAllData(false, [table, "audit_logs"]);
      return true;
    } catch (err) {
      reportError(err, `Error updating ${label.toLowerCase()}.`);
      return false;
    }
  }

  async function deleteLookupItem(table: ChoiceTable, column: string, item: EditableListItem, label: string) {
    if (!confirm(`Are you sure you want to delete ${label} "${item.value}"?`)) return;
    try {
      setError("");
      const baseQuery = supabase.from(table).delete();
      const { error } = item.id ? await baseQuery.eq("id", item.id) : await baseQuery.eq(column, item.value);
      if (error) throw error;
      await logAuditEvent({
        table_name: table,
        action: "DELETE",
        record_id: item.id,
        user_name: adminUser || "Admin",
        summary: `Deleted ${label} "${item.value}"`,
        old_data: { [column]: item.value },
      });
      showFeedback(`${label} deleted.`);
      void loadAllData(false, [table, "audit_logs"]);
    } catch (err) {
      reportError(err, `Error deleting ${label.toLowerCase()}.`);
    }
  }

  function openNewAnnotationModal() {
    setAnnotationForm(createEmptyAnnotationForm());
    setAnnotationModalOpen(true);
  }

  function openEditAnnotationModal(anno: DbAnnotation) {
    setAnnotationForm(annotationToForm(anno));
    setAnnotationModalOpen(true);
  }

  async function handleSaveAnnotationForm(e: React.FormEvent) {
    e.preventDefault();
    if (
      !annotationForm.start_filename.trim() ||
      !annotationForm.end_filename.trim() ||
      !annotationForm.camera_location.trim() ||
      !annotationForm.camera_unit.trim() ||
      !annotationForm.retrieval_date.trim() ||
      !annotationForm.reviewer_name.trim()
    ) {
      setError("Start filename, end filename, camera location, camera unit, date, and reviewer are required.");
      return;
    }

    setSavingAnnotation(true);
    try {
      setError("");
      const payload = {
        start_filename: annotationForm.start_filename.trim(),
        end_filename: annotationForm.end_filename.trim(),
        camera_location: annotationForm.camera_location.trim(),
        camera_unit: annotationForm.camera_unit.trim(),
        retrieval_date: annotationForm.retrieval_date.trim(),
        category: annotationForm.category.trim() || (annotationForm.quality.trim() ? "quality" : ""),
        species: annotationForm.species.trim(),
        age: annotationForm.age.trim(),
        banded: annotationForm.banded.trim(),
        behavior: annotationForm.behavior.trim(),
        quality: annotationForm.quality.trim() || null,
        sequence_start_time: annotationForm.sequence_start_time.trim() || null,
        sequence_end_time: annotationForm.sequence_end_time.trim() || null,
        is_single_image: annotationForm.is_single_image,
        reviewer_name: annotationForm.reviewer_name.trim(),
        notes: annotationForm.notes.trim() || null,
      };

      if (annotationForm.id) {
        const { error } = await supabase.from("annotations").update(payload).eq("id", annotationForm.id);
        if (error) throw error;
        await logAuditEvent({
          table_name: "annotations",
          action: "UPDATE",
          record_id: annotationForm.id,
          user_name: adminUser || payload.reviewer_name || "Admin",
          summary: `Updated annotation ${payload.start_filename} to ${payload.end_filename}`,
          new_data: payload,
        });
        showFeedback("Annotation updated.");
      } else {
        const { error } = await supabase.from("annotations").insert(payload);
        if (error) throw error;
        await logAuditEvent({
          table_name: "annotations",
          action: "CREATE",
          user_name: adminUser || payload.reviewer_name || "Admin",
          summary: `Added annotation ${payload.start_filename} to ${payload.end_filename}`,
          new_data: payload,
        });
        showFeedback("Annotation created.");
      }

      setAnnotationModalOpen(false);
      void loadAllData(false, ["annotations", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error saving annotation.");
    } finally {
      setSavingAnnotation(false);
    }
  }

  async function handleDeleteAnnotation(id: string) {
    if (!confirm("Are you sure you want to delete this annotation from the database?")) return;
    try {
      setError("");
      const target = annotationsList.find((a) => a.id === id);
      const { error } = await supabase.from("annotations").delete().eq("id", id);
      if (error) throw error;
      await logAuditEvent({
        table_name: "annotations",
        action: "DELETE",
        record_id: id,
        user_name: adminUser || "Admin",
        summary: `Deleted annotation for images ${target?.start_filename || id} to ${target?.end_filename || ""}`,
        old_data: target || { id },
      });
      showFeedback("Annotation deleted.");
      void loadAllData(false, ["annotations", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error deleting annotation.");
    }
  }

  async function handleExportAnnotationsCsv() {
    if (exportingAnnotations) return;
    setExportingAnnotations(true);
    try {
      const exported: DbAnnotation[] = [];
      let cursor: AnnotationCursor | null = null;
      for (;;) {
        const page = await fetchAnnotationPage(annotationQuery, cursor, 500);
        exported.push(...page.rows);
        if (!page.hasNext) break;
        cursor = page.rows[page.rows.length - 1];
      }
      downloadAnnotationsCsv(exported);
    } catch (err: any) {
      setError(err.message || "Could not export annotations.");
    } finally {
      setExportingAnnotations(false);
    }
  }

  const closeAnnotationModal = useCallback(() => setAnnotationModalOpen(false), []);
  const closeHelp = useCallback(() => setIsHelpOpen(false), []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isHelpOpen || annotationModalOpen || event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      if (event.key === "?") {
        event.preventDefault();
        setIsHelpOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [annotationModalOpen, isHelpOpen]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><AppLogo /></div>
          <div>
            <h1>Seabird NestCam</h1>
            <p>Management &amp; Admin Dashboard</p>
          </div>
        </div>
        <div className="topbar-actions">
          <label className="admin-user-field">
            <span>Admin / User:</span>
            <input
              type="text"
              list="admin-user-list"
              value={adminUser}
              onChange={(e) => handleSetAdminUser(e.target.value)}
              placeholder="Your Name"
            />
            <datalist id="admin-user-list">
              {choices.teamMembers.map((m) => (
                <option key={m.name} value={m.name} />
              ))}
            </datalist>
          </label>
          <ThemeToggle />
          <button
            className="button button-ghost"
            type="button"
            onClick={() => setIsHelpOpen(true)}
            title="How this app works (?)"
          >
            <HelpCircle size={20} aria-hidden="true" /> Help
          </button>
          <button className="button" type="button" onClick={() => { void loadAllData(); }} title="Refresh database tables">
            <RefreshCw size={20} aria-hidden="true" /> Refresh
          </button>
          <button className="button button-primary" type="button" onClick={onBack}>
            Back to Annotations
          </button>
        </div>
      </header>

      <main>
      <nav className="nav-tab-bar" aria-label="Management options">
        <button
          type="button"
          className={`nav-tab ${activeTab === "progress" ? "active" : ""}`}
          aria-current={activeTab === "progress" ? "page" : undefined}
          onClick={() => setActiveTab("progress")}
        >
          Progress
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "dropdowns" ? "active" : ""}`}
          aria-current={activeTab === "dropdowns" ? "page" : undefined}
          onClick={() => setActiveTab("dropdowns")}
        >
          Camera Units, Locations &amp; Team
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "species_behaviors" ? "active" : ""}`}
          aria-current={activeTab === "species_behaviors" ? "page" : undefined}
          onClick={() => setActiveTab("species_behaviors")}
        >
          Species, Behaviors &amp; Attributes
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "templates" ? "active" : ""}`}
          aria-current={activeTab === "templates" ? "page" : undefined}
          onClick={() => setActiveTab("templates")}
        >
          Annotation Templates
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "annotations" ? "active" : ""}`}
          aria-current={activeTab === "annotations" ? "page" : undefined}
          onClick={() => setActiveTab("annotations")}
        >
          Annotations Database
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "audit_trail" ? "active" : ""}`}
          aria-current={activeTab === "audit_trail" ? "page" : undefined}
          onClick={() => setActiveTab("audit_trail")}
        >
          Activity Log ({auditLogs.length})
        </button>
      </nav>

      {error && (
        <div className="form-alert form-alert--error" role="alert" style={{ marginBottom: "20px" }}>
          <TriangleAlert size={20} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {actionMessage && (
        <div className="sync-note success" style={{ marginBottom: "20px" }}>
          <span>{actionMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="empty-state" style={{ minHeight: "300px" }}>
          <RefreshCw size={32} className="sync-spin" aria-hidden="true" />
          <strong>Loading database tables...</strong>
        </div>
      ) : (
        <div key={activeTab} className="tab-content">
          {activeTab === "progress" && <ProgressTab/>}
          {activeTab === "dropdowns" && (
            <DropdownsTab
              choices={choices}
              adminUser={adminUser}
              onUpdateLookupItem={updateLookupItem}
              onDeleteLookupItem={deleteLookupItem}
              onRefreshTables={refreshTables}
              onFeedback={showFeedback}
              onError={reportError}
              onClearError={clearError}
              onSetErrorMessage={setError}
            />
          )}

          {activeTab === "species_behaviors" && (
            <SpeciesBehaviorsTab
              choices={choices}
              availableCategories={availableCategories}
              adminUser={adminUser}
              onUpdateLookupItem={updateLookupItem}
              onDeleteLookupItem={deleteLookupItem}
              onRefreshTables={refreshTables}
              onFeedback={showFeedback}
              onError={reportError}
              onClearError={clearError}
            />
          )}

          {activeTab === "templates" && (
            <TemplatesTab
              choices={choices}
              speciesByCode={speciesByCode}
              adminUser={adminUser}
              onRefreshTables={refreshTables}
              onFeedback={showFeedback}
              onError={reportError}
              onClearError={clearError}
              onSetErrorMessage={setError}
            />
          )}

          {activeTab === "annotations" && (
            <AnnotationsTab
              annotationsList={annotationsList}
              annotationSearch={annotationSearch}
              annotationQuery={annotationQuery}
              hasNextPage={hasNextPage}
              annotationsLoading={annotationsLoading}
              exportingAnnotations={exportingAnnotations}
              choices={choices}
              availableCategories={availableCategories}
              adminUser={adminUser}
              onAnnotationSearchChange={setAnnotationSearch}
              onQueryChange={setAnnotationQuery}
              onOpenNewModal={openNewAnnotationModal}
              onOpenEditModal={openEditAnnotationModal}
              onDeleteAnnotation={handleDeleteAnnotation}
              onExportCsv={handleExportAnnotationsCsv}
              onRefreshTables={refreshTables}
              onFeedback={showFeedback}
              onError={reportError}
              onClearError={clearError}
            />
          )}

          {activeTab === "audit_trail" && <AuditTrailTab auditLogs={auditLogs} />}
        </div>
      )}

      </main>

      <AnnotationFormModal
        isOpen={annotationModalOpen}
        form={annotationForm}
        choices={choices}
        saving={savingAnnotation}
        onChange={setAnnotationForm}
        onSubmit={handleSaveAnnotationForm}
        onClose={closeAnnotationModal}
      />

      <HelpDialog open={isHelpOpen} onClose={closeHelp} />
    </div>
  );
}
