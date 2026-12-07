"use client";

import { RefreshCw, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fetchChoiceTable, type ChoiceTable } from "@/lib/choices";
import { fetchAnnotationPage, type AnnotationCursor, type DbAnnotation } from "@/lib/annotation-queries";
import { CHOICE_TABLES, subscribeToDatabaseChanges } from "@/lib/realtime";
import {
  buildSpeciesCodeMap,
  buildTemplateLabel,
  formatCategoryLabel,
  type AgeItem,
  type AnnotationTemplate,
  type BandedItem,
  type DynamicChoices,
  type SpeciesItem,
  fallbackChoices,
} from "@/lib/annotation-data";
import { logAuditEvent, type AuditLogRecord } from "@/lib/audit-logger";
import { AppLogo } from "@/components/AppLogo";
import { EditableListCard, type EditableListItem } from "@/components/EditableListCard";

type ActiveTab = "dropdowns" | "species_behaviors" | "templates" | "annotations" | "audit_trail";

interface ManagementDashboardProps {
  onBack: () => void;
}

type AnnotationFormState = {
  id?: string;
  start_filename: string;
  end_filename: string;
  camera_location: string;
  camera_unit: string;
  retrieval_date: string;
  category: string;
  species: string;
  age: string;
  banded: string;
  behavior: string;
  quality: string;
  sequence_start_time: string;
  sequence_end_time: string;
  is_single_image: string;
  reviewer_name: string;
  notes: string;
};

function createEmptyAnnotationForm(): AnnotationFormState {
  return {
    start_filename: "",
    end_filename: "",
    camera_location: "",
    camera_unit: "",
    retrieval_date: new Date().toISOString().slice(0, 10),
    category: "seabird",
    species: "",
    age: "",
    banded: "",
    behavior: "",
    quality: "",
    sequence_start_time: "",
    sequence_end_time: "",
    is_single_image: "false",
    reviewer_name: "",
    notes: "",
  };
}

function annotationToForm(anno: DbAnnotation): AnnotationFormState {
  return {
    id: anno.id,
    start_filename: anno.start_filename,
    end_filename: anno.end_filename,
    camera_location: anno.camera_location,
    camera_unit: anno.camera_unit,
    retrieval_date: anno.retrieval_date,
    category: anno.category,
    species: anno.species,
    age: anno.age,
    banded: anno.banded,
    behavior: anno.behavior,
    quality: anno.quality || "",
    sequence_start_time: anno.sequence_start_time || "",
    sequence_end_time: anno.sequence_end_time || "",
    is_single_image: anno.is_single_image || "false",
    reviewer_name: anno.reviewer_name,
    notes: anno.notes || "",
  };
}

function categoryBadgeClass(category: string): string {
  const normalized = category.toLowerCase();
  if (normalized === "seabird" || normalized === "predator" || normalized === "native_bird" || normalized === "quality") {
    return normalized;
  }
  return "default-category";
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

  const [newCamera, setNewCamera] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newReviewer, setNewReviewer] = useState("");
  const [bulkLocationsText, setBulkLocationsText] = useState("");
  const [bulkCamerasText, setBulkCamerasText] = useState("");
  const [bulkLocationsImporting, setBulkLocationsImporting] = useState(false);
  const [bulkCamerasImporting, setBulkCamerasImporting] = useState(false);

  const [speciesSearch, setSpeciesSearch] = useState("");
  const [newSpeciesCode, setNewSpeciesCode] = useState("");
  const [newSpeciesCommon, setNewSpeciesCommon] = useState("");
  const [newSpeciesScientific, setNewSpeciesScientific] = useState("");
  const [newSpeciesCategory, setNewSpeciesCategory] = useState("seabird");
  const [editingSpeciesKey, setEditingSpeciesKey] = useState<string | null>(null);
  const [speciesDraft, setSpeciesDraft] = useState<SpeciesItem>({
    species_code: "",
    common_name: "",
    scientific_name: "",
    category: "seabird",
  });

  const [newBehaviorName, setNewBehaviorName] = useState("");

  const [newAgeLabel, setNewAgeLabel] = useState("");
  const [newAgeCode, setNewAgeCode] = useState("");
  const [editingAgeKey, setEditingAgeKey] = useState<string | null>(null);
  const [ageDraft, setAgeDraft] = useState<AgeItem>({ age: "", code: "" });

  const [newBandedValue, setNewBandedValue] = useState("");
  const [newBandedNotes, setNewBandedNotes] = useState("");
  const [editingBandedKey, setEditingBandedKey] = useState<string | null>(null);
  const [bandedDraft, setBandedDraft] = useState<BandedItem>({ banded: "", notes: "" });

  const [newQualityValue, setNewQualityValue] = useState("");

  const [newTemplateLabel, setNewTemplateLabel] = useState("");
  const [newTemplateSpecies, setNewTemplateSpecies] = useState("");
  const [newTemplateAge, setNewTemplateAge] = useState("");
  const [newTemplateBehavior, setNewTemplateBehavior] = useState("");
  const [newTemplateBanded, setNewTemplateBanded] = useState("no");
  const [newTemplateNotes, setNewTemplateNotes] = useState("");
  const [editingTemplateKey, setEditingTemplateKey] = useState<string | null>(null);
  const [templateDraft, setTemplateDraft] = useState<AnnotationTemplate>({
    label: "",
    species: "",
    age: "",
    behavior: "",
    banded: "no",
    notes: "",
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
  const { cameraUnit: filterCameraUnit, cameraLocation: filterCameraLocation, category: filterCategory, date: filterDate } = annotationQuery;
  const [hasNextPage, setHasNextPage] = useState(false);
  const [annotationsLoading, setAnnotationsLoading] = useState(false);
  const [exportingAnnotations, setExportingAnnotations] = useState(false);
  const [annotationModalOpen, setAnnotationModalOpen] = useState(false);
  const [annotationForm, setAnnotationForm] = useState<AnnotationFormState>(createEmptyAnnotationForm());
  const [savingAnnotation, setSavingAnnotation] = useState(false);

  const setFilterCameraUnit = (cameraUnit: string) => setAnnotationQuery((prev) => ({ ...prev, cameraUnit, cursors: [null] }));
  const setFilterCameraLocation = (cameraLocation: string) => setAnnotationQuery((prev) => ({ ...prev, cameraLocation, cursors: [null] }));
  const setFilterCategory = (category: string) => setAnnotationQuery((prev) => ({ ...prev, category, cursors: [null] }));

  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [auditTableFilter, setAuditTableFilter] = useState("");
  const [auditUserFilter, setAuditUserFilter] = useState("");
  const [viewingLogDetails, setViewingLogDetails] = useState<AuditLogRecord | null>(null);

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

  const filteredSpecies = useMemo(() => {
    const q = speciesSearch.trim().toLowerCase();
    if (!q) return choices.species;
    return choices.species.filter(
      (s) =>
        s.species_code.toLowerCase().includes(q) ||
        s.common_name.toLowerCase().includes(q) ||
        s.scientific_name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q),
    );
  }, [choices.species, speciesSearch]);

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

  async function loadAllData(showLoading = true, tables: readonly string[] = [...CHOICE_TABLES, "annotations", "audit_logs"]) {
    if (showLoading) setLoading(true);
    setError("");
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
  }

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
  }, []);

  function showFeedback(msg: string) {
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    setActionMessage(msg);
    feedbackTimeoutRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setActionMessage("");
      }
    }, 3500);
  }

  function reportError(err: unknown, fallback: string) {
    const message = err instanceof Error ? err.message : (err as { message?: string })?.message || fallback;
    setError(message);
  }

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

  async function handleAddCamera(e: React.FormEvent) {
    e.preventDefault();
    const name = newCamera.trim();
    if (!name) return;
    try {
      setError("");
      const { error } = await supabase.from("cameras").insert({ name });
      if (error) throw error;
      await logAuditEvent({
        table_name: "cameras",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Camera Unit "${name}"`,
        new_data: { name },
      });
      setNewCamera("");
      showFeedback(`Camera Unit "${name}" added.`);
      void loadAllData(false, ["cameras", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding camera unit.");
    }
  }

  async function handleAddLocation(e: React.FormEvent) {
    e.preventDefault();
    const name = newLocation.trim();
    if (!name) return;
    try {
      setError("");
      const { error } = await supabase.from("site_locations").insert({ name });
      if (error) throw error;
      await logAuditEvent({
        table_name: "site_locations",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Camera Location "${name}"`,
        new_data: { name },
      });
      setNewLocation("");
      showFeedback(`Camera Location "${name}" added.`);
      void loadAllData(false, ["site_locations", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding camera location.");
    }
  }

  async function handleAddReviewer(e: React.FormEvent) {
    e.preventDefault();
    const name = newReviewer.trim();
    if (!name) return;
    try {
      setError("");
      const { error } = await supabase.from("team_members").insert({ name });
      if (error) throw error;
      await logAuditEvent({
        table_name: "team_members",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Reviewer "${name}"`,
        new_data: { name },
      });
      setNewReviewer("");
      showFeedback(`Reviewer "${name}" added.`);
      void loadAllData(false, ["team_members", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding reviewer.");
    }
  }

  async function handleBulkImportLocations() {
    if (!bulkLocationsText.trim()) return;
    setBulkLocationsImporting(true);
    try {
      setError("");
      const items = bulkLocationsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const uniqueItems = Array.from(new Set(items));
      const existingLocations = new Set(choices.locations.map((l) => l.name));
      const newItems = uniqueItems.filter((item) => !existingLocations.has(item));

      if (newItems.length === 0) {
        setError("All entered Camera Locations are already present in the database.");
        return;
      }

      const { error } = await supabase.from("site_locations").insert(newItems.map((name) => ({ name })));
      if (error) throw error;

      await logAuditEvent({
        table_name: "site_locations",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Bulk imported ${newItems.length} Camera Location(s)`,
        new_data: { count: newItems.length, items: newItems },
      });

      setBulkLocationsText("");
      showFeedback(`Successfully imported ${newItems.length} new Camera Location(s).`);
      void loadAllData(false, ["site_locations", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error performing bulk import.");
    } finally {
      setBulkLocationsImporting(false);
    }
  }

  async function handleBulkImportCameras() {
    if (!bulkCamerasText.trim()) return;
    setBulkCamerasImporting(true);
    try {
      setError("");
      const items = bulkCamerasText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const uniqueItems = Array.from(new Set(items));
      const existingCameras = new Set(choices.cameras.map((c) => c.name));
      const newItems = uniqueItems.filter((item) => !existingCameras.has(item));

      if (newItems.length === 0) {
        setError("All entered Camera Units are already present in the database.");
        return;
      }

      const { error } = await supabase.from("cameras").insert(newItems.map((name) => ({ name })));
      if (error) throw error;

      await logAuditEvent({
        table_name: "cameras",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Bulk imported ${newItems.length} Camera Unit(s)`,
        new_data: { count: newItems.length, items: newItems },
      });

      setBulkCamerasText("");
      showFeedback(`Successfully imported ${newItems.length} new Camera Unit(s).`);
      void loadAllData(false, ["cameras", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error performing bulk import.");
    } finally {
      setBulkCamerasImporting(false);
    }
  }

  async function handleAddSpecies(e: React.FormEvent) {
    e.preventDefault();
    const species_code = newSpeciesCode.trim().toUpperCase();
    const common_name = newSpeciesCommon.trim();
    const scientific_name = newSpeciesScientific.trim();
    const category = newSpeciesCategory.trim();
    if (!species_code || !common_name || !category) return;
    try {
      setError("");
      const payload = { species_code, common_name, scientific_name, category };
      const { error } = await supabase.from("species").insert(payload);
      if (error) throw error;
      await logAuditEvent({
        table_name: "species",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added ${category} Species "${species_code}" (${common_name})`,
        new_data: payload,
      });
      setNewSpeciesCode("");
      setNewSpeciesCommon("");
      setNewSpeciesScientific("");
      showFeedback(`Species "${species_code}" added.`);
      void loadAllData(false, ["species", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding species.");
    }
  }

  async function handleSaveSpeciesEdit(original: SpeciesItem) {
    const payload = {
      species_code: speciesDraft.species_code.trim().toUpperCase(),
      common_name: speciesDraft.common_name.trim(),
      scientific_name: speciesDraft.scientific_name.trim(),
      category: speciesDraft.category.trim(),
    };
    if (!payload.species_code || !payload.common_name || !payload.category) return;
    try {
      setError("");
      const query = supabase.from("species").update(payload);
      const { error } = original.id
        ? await query.eq("id", original.id)
        : await query.eq("species_code", original.species_code);
      if (error) throw error;
      await logAuditEvent({
        table_name: "species",
        action: "UPDATE",
        record_id: original.id,
        user_name: adminUser || "Admin",
        summary: `Updated Species "${original.species_code}"`,
        old_data: original,
        new_data: payload,
      });
      setEditingSpeciesKey(null);
      showFeedback(`Species "${payload.species_code}" updated.`);
      void loadAllData(false, ["species", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error updating species.");
    }
  }

  async function handleDeleteSpecies(spec: SpeciesItem) {
    if (!confirm(`Are you sure you want to delete species "${spec.species_code}"?`)) return;
    try {
      setError("");
      const query = supabase.from("species").delete();
      const { error } = spec.id
        ? await query.eq("id", spec.id)
        : await query.eq("species_code", spec.species_code);
      if (error) throw error;
      await logAuditEvent({
        table_name: "species",
        action: "DELETE",
        record_id: spec.id,
        user_name: adminUser || "Admin",
        summary: `Deleted Species "${spec.species_code}"`,
        old_data: spec,
      });
      showFeedback("Species deleted.");
      void loadAllData(false, ["species", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error deleting species.");
    }
  }

  async function handleAddBehavior(e: React.FormEvent) {
    e.preventDefault();
    const name = newBehaviorName.trim();
    if (!name) return;
    try {
      setError("");
      const { error } = await supabase.from("behaviors").insert({ name });
      if (error) throw error;
      await logAuditEvent({
        table_name: "behaviors",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Behavior "${name}"`,
        new_data: { name },
      });
      setNewBehaviorName("");
      showFeedback(`Behavior "${name}" added.`);
      void loadAllData(false, ["behaviors", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding behavior.");
    }
  }

  async function handleAddAge(e: React.FormEvent) {
    e.preventDefault();
    const age = newAgeLabel.trim();
    const code = newAgeCode.trim().toUpperCase();
    if (!age || !code) return;
    try {
      setError("");
      const payload = { age, code };
      const { error } = await supabase.from("age").insert(payload);
      if (error) throw error;
      await logAuditEvent({
        table_name: "age",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Age "${code}" (${age})`,
        new_data: payload,
      });
      setNewAgeLabel("");
      setNewAgeCode("");
      showFeedback(`Age "${code}" added.`);
      void loadAllData(false, ["age", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding age.");
    }
  }

  async function handleSaveAgeEdit(original: AgeItem) {
    const payload = { age: ageDraft.age.trim(), code: ageDraft.code.trim().toUpperCase() };
    if (!payload.age || !payload.code) return;
    try {
      setError("");
      const query = supabase.from("age").update(payload);
      const { error } = original.id ? await query.eq("id", original.id) : await query.eq("code", original.code);
      if (error) throw error;
      await logAuditEvent({
        table_name: "age",
        action: "UPDATE",
        record_id: original.id,
        user_name: adminUser || "Admin",
        summary: `Updated Age "${original.code}"`,
        old_data: original,
        new_data: payload,
      });
      setEditingAgeKey(null);
      showFeedback(`Age "${payload.code}" updated.`);
      void loadAllData(false, ["age", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error updating age.");
    }
  }

  async function handleDeleteAge(item: AgeItem) {
    if (!confirm(`Are you sure you want to delete age "${item.code}"?`)) return;
    try {
      setError("");
      const query = supabase.from("age").delete();
      const { error } = item.id ? await query.eq("id", item.id) : await query.eq("code", item.code);
      if (error) throw error;
      await logAuditEvent({
        table_name: "age",
        action: "DELETE",
        record_id: item.id,
        user_name: adminUser || "Admin",
        summary: `Deleted Age "${item.code}"`,
        old_data: item,
      });
      showFeedback("Age deleted.");
      void loadAllData(false, ["age", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error deleting age.");
    }
  }

  async function handleAddBanded(e: React.FormEvent) {
    e.preventDefault();
    const banded = newBandedValue.trim();
    const notes = newBandedNotes.trim();
    if (!banded) return;
    try {
      setError("");
      const payload = { banded, notes: notes || null };
      const { error } = await supabase.from("banded").insert(payload);
      if (error) throw error;
      await logAuditEvent({
        table_name: "banded",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Banded option "${banded}"`,
        new_data: payload,
      });
      setNewBandedValue("");
      setNewBandedNotes("");
      showFeedback(`Banded option "${banded}" added.`);
      void loadAllData(false, ["banded", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding banded option.");
    }
  }

  async function handleSaveBandedEdit(original: BandedItem) {
    const payload = { banded: bandedDraft.banded.trim(), notes: bandedDraft.notes.trim() || null };
    if (!payload.banded) return;
    try {
      setError("");
      const query = supabase.from("banded").update(payload);
      const { error } = original.id ? await query.eq("id", original.id) : await query.eq("banded", original.banded);
      if (error) throw error;
      await logAuditEvent({
        table_name: "banded",
        action: "UPDATE",
        record_id: original.id,
        user_name: adminUser || "Admin",
        summary: `Updated Banded option "${original.banded}"`,
        old_data: original,
        new_data: payload,
      });
      setEditingBandedKey(null);
      showFeedback(`Banded option "${payload.banded}" updated.`);
      void loadAllData(false, ["banded", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error updating banded option.");
    }
  }

  async function handleDeleteBanded(item: BandedItem) {
    if (!confirm(`Are you sure you want to delete banded option "${item.banded}"?`)) return;
    try {
      setError("");
      const query = supabase.from("banded").delete();
      const { error } = item.id ? await query.eq("id", item.id) : await query.eq("banded", item.banded);
      if (error) throw error;
      await logAuditEvent({
        table_name: "banded",
        action: "DELETE",
        record_id: item.id,
        user_name: adminUser || "Admin",
        summary: `Deleted Banded option "${item.banded}"`,
        old_data: item,
      });
      showFeedback("Banded option deleted.");
      void loadAllData(false, ["banded", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error deleting banded option.");
    }
  }

  async function handleAddQuality(e: React.FormEvent) {
    e.preventDefault();
    const quality = newQualityValue.trim();
    if (!quality) return;
    try {
      setError("");
      const { error } = await supabase.from("quality").insert({ quality });
      if (error) throw error;
      await logAuditEvent({
        table_name: "quality",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Quality flag "${quality}"`,
        new_data: { quality },
      });
      setNewQualityValue("");
      showFeedback(`Quality flag "${quality}" added.`);
      void loadAllData(false, ["quality", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error adding quality flag.");
    }
  }

  async function handleAddTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!newTemplateSpecies || !newTemplateAge || !newTemplateBehavior || !newTemplateBanded) {
      setError("Please select species, age, behavior, and banded values for the template.");
      return;
    }
    try {
      setError("");
      const label =
        newTemplateLabel.trim() ||
        buildTemplateLabel({
          species: newTemplateSpecies,
          age: newTemplateAge,
          behavior: newTemplateBehavior,
          banded: newTemplateBanded,
        });
      const templateData = {
        label,
        species: newTemplateSpecies,
        age: newTemplateAge,
        behavior: newTemplateBehavior,
        banded: newTemplateBanded,
        notes: newTemplateNotes.trim() || null,
      };
      const { error } = await supabase.from("templates").insert(templateData);
      if (error) throw error;
      await logAuditEvent({
        table_name: "templates",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Created Template "${label}"`,
        new_data: templateData,
      });
      setNewTemplateLabel("");
      setNewTemplateSpecies("");
      setNewTemplateAge("");
      setNewTemplateBehavior("");
      setNewTemplateBanded("no");
      setNewTemplateNotes("");
      showFeedback(`Template "${label}" created.`);
      void loadAllData(false, ["templates", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error creating template.");
    }
  }

  async function handleSaveTemplateEdit(original: AnnotationTemplate) {
    const label =
      templateDraft.label.trim() ||
      buildTemplateLabel({
        species: templateDraft.species,
        age: templateDraft.age,
        behavior: templateDraft.behavior,
        banded: templateDraft.banded,
      });
    if (!templateDraft.species || !templateDraft.age || !templateDraft.behavior || !templateDraft.banded) return;
    const payload = {
      label,
      species: templateDraft.species,
      age: templateDraft.age,
      behavior: templateDraft.behavior,
      banded: templateDraft.banded,
      notes: templateDraft.notes?.trim() || null,
    };
    try {
      setError("");
      const query = supabase.from("templates").update(payload);
      const { error } = original.id
        ? await query.eq("id", original.id)
        : await query.eq("label", original.label);
      if (error) throw error;
      await logAuditEvent({
        table_name: "templates",
        action: "UPDATE",
        record_id: original.id,
        user_name: adminUser || "Admin",
        summary: `Updated Template "${original.label}"`,
        old_data: original,
        new_data: payload,
      });
      setEditingTemplateKey(null);
      showFeedback(`Template "${label}" updated.`);
      void loadAllData(false, ["templates", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error updating template.");
    }
  }

  async function handleDeleteTemplate(temp: AnnotationTemplate) {
    if (!confirm(`Are you sure you want to delete template "${temp.label}"?`)) return;
    try {
      setError("");
      const query = supabase.from("templates").delete();
      const { error } = temp.id ? await query.eq("id", temp.id) : await query.eq("label", temp.label);
      if (error) throw error;
      await logAuditEvent({
        table_name: "templates",
        action: "DELETE",
        record_id: temp.id,
        user_name: adminUser || "Admin",
        summary: `Deleted template "${temp.label}"`,
        old_data: temp,
      });
      showFeedback("Template deleted.");
      void loadAllData(false, ["templates", "audit_logs"]);
    } catch (err) {
      reportError(err, "Error deleting template.");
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

  const uniqueAuditUsers = useMemo(() => {
    return Array.from(new Set(auditLogs.map((l) => l.user_name).filter(Boolean))).sort();
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const query = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter && log.action !== auditActionFilter) return false;
      if (auditTableFilter && log.table_name !== auditTableFilter) return false;
      if (auditUserFilter && log.user_name !== auditUserFilter) return false;
      if (query) {
        const matches =
          log.summary?.toLowerCase().includes(query) ||
          log.user_name?.toLowerCase().includes(query) ||
          log.table_name?.toLowerCase().includes(query) ||
          log.action?.toLowerCase().includes(query);
        if (!matches) return false;
      }
      return true;
    });
  }, [auditActionFilter, auditLogs, auditSearch, auditTableFilter, auditUserFilter]);

  function handleExportAuditCsv() {
    if (!filteredAuditLogs.length) return;
    const columns = ["Timestamp", "User", "Action", "Target Table", "Summary", "Previous Data", "New Data"];
    const header = columns.join(",");
    const rows = filteredAuditLogs.map((log) =>
      [
        log.created_at,
        log.user_name,
        log.action,
        log.table_name,
        log.summary,
        log.old_data ? JSON.stringify(log.old_data) : "",
        log.new_data ? JSON.stringify(log.new_data) : "",
      ]
        .map((val) => `"${String(val).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = objectUrl;
    downloadLink.download = `supabase-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    downloadLink.click();
    URL.revokeObjectURL(objectUrl);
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
      if (!exported.length) return;
      const columns = [
        "Start Filename",
        "End Filename",
        "Camera Location",
        "Camera Unit",
        "Retrieval Date",
        "Category",
        "Species",
        "Age",
        "Banded",
        "Behavior",
        "Quality",
        "Sequence Start Time",
        "Sequence End Time",
        "Is Single Image",
        "Reviewer Name",
        "Notes",
        "Created At",
      ];
      const header = columns.join(",");
      const rows = exported.map((anno) =>
        [
          anno.start_filename,
          anno.end_filename,
          anno.camera_location,
          anno.camera_unit,
          anno.retrieval_date,
          anno.category,
          anno.species,
          anno.age,
          anno.banded,
          anno.behavior,
          anno.quality || "",
          anno.sequence_start_time || "",
          anno.sequence_end_time || "",
          anno.is_single_image,
          anno.reviewer_name,
          anno.notes || "",
          anno.created_at || "",
        ]
          .map((val) => `"${String(val).replace(/"/g, '""')}"`)
          .join(","),
      );
      const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
      const objectUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      downloadLink.href = objectUrl;
      downloadLink.download = `supabase-annotations-${new Date().toISOString().slice(0, 10)}.csv`;
      downloadLink.click();
      URL.revokeObjectURL(objectUrl);
    } catch (err: any) {
      setError(err.message || "Could not export annotations.");
    } finally {
      setExportingAnnotations(false);
    }
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><AppLogo /></div>
          <div>
            <h1>KESRP NestCam</h1>
            <p>Management & Admin Dashboard</p>
          </div>
        </div>
        <div className="topbar-actions" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.85rem", fontWeight: "700", color: "var(--muted)" }}>
            <span>Admin / User:</span>
            <input
              type="text"
              list="admin-user-list"
              value={adminUser}
              onChange={(e) => handleSetAdminUser(e.target.value)}
              placeholder="Your Name"
              style={{ minHeight: "34px", padding: "4px 8px", fontSize: "0.85rem", width: "140px", borderRadius: "6px", border: "1px solid var(--line)" }}
            />
            <datalist id="admin-user-list">
              {choices.teamMembers.map((m) => (
                <option key={m.name} value={m.name} />
              ))}
            </datalist>
          </label>
          <button className="button" type="button" onClick={() => { void loadAllData(); }} title="Refresh tables">
            <RefreshCw size={20} aria-hidden="true" /> Sync Data
          </button>
          <button className="button button-primary" type="button" onClick={onBack}>
            Back to Annotations
          </button>
        </div>
      </div>

      <nav className="nav-tab-bar" aria-label="Management options">
        <button
          className={`nav-tab ${activeTab === "dropdowns" ? "active" : ""}`}
          onClick={() => setActiveTab("dropdowns")}
        >
          Camera Units, Locations & Team
        </button>
        <button
          className={`nav-tab ${activeTab === "species_behaviors" ? "active" : ""}`}
          onClick={() => setActiveTab("species_behaviors")}
        >
          Species, Behaviors & Attributes
        </button>
        <button
          className={`nav-tab ${activeTab === "templates" ? "active" : ""}`}
          onClick={() => setActiveTab("templates")}
        >
          Annotation Templates
        </button>
        <button
          className={`nav-tab ${activeTab === "annotations" ? "active" : ""}`}
          onClick={() => setActiveTab("annotations")}
        >
          Annotations Database
        </button>
        <button
          className={`nav-tab ${activeTab === "audit_trail" ? "active" : ""}`}
          onClick={() => setActiveTab("audit_trail")}
        >
          Activity Log ({auditLogs.length})
        </button>
      </nav>

      {error && (
        <div className="form-alert" role="alert" style={{ marginBottom: "20px" }}>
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
          <RefreshCw size={32} aria-hidden="true" />
          <strong>Synchronizing with Supabase database...</strong>
        </div>
      ) : (
        <div>
          {activeTab === "dropdowns" && (
            <>
              <div className="dashboard-panel">
                <div className="form-grid" style={{ gap: "20px" }}>
                  <EditableListCard
                    title={`Active Camera Units (${choices.cameras.length})`}
                    columnHeader="Camera Unit"
                    items={choices.cameras.map((c) => ({ id: c.id, value: c.name }))}
                    emptyMessage="No camera units configured."
                    searchPlaceholder="Filter camera units..."
                    onSaveEdit={(item, nextValue) => updateLookupItem("cameras", "name", item, nextValue, "Camera Unit")}
                    onDelete={(item) => deleteLookupItem("cameras", "name", item, "Camera Unit")}
                  />

                  <EditableListCard
                    title={`Camera Locations (${choices.locations.length})`}
                    columnHeader="Camera Location"
                    items={choices.locations.map((l) => ({ id: l.id, value: l.name }))}
                    emptyMessage="No camera locations configured."
                    searchPlaceholder="Filter locations..."
                    onSaveEdit={(item, nextValue) => updateLookupItem("site_locations", "name", item, nextValue, "Camera Location")}
                    onDelete={(item) => deleteLookupItem("site_locations", "name", item, "Camera Location")}
                  />

                  <EditableListCard
                    title={`Team Members / Reviewers (${choices.teamMembers.length})`}
                    columnHeader="Reviewer Name"
                    items={choices.teamMembers.map((m) => ({ id: m.id, value: m.name }))}
                    emptyMessage="No team members configured."
                    onSaveEdit={(item, nextValue) => updateLookupItem("team_members", "name", item, nextValue, "Reviewer")}
                    onDelete={(item) => deleteLookupItem("team_members", "name", item, "Reviewer")}
                  />
                </div>

                <div className="form-grid" style={{ gap: "20px" }}>
                  <div className="admin-card">
                    <h3>Add New Camera Unit</h3>
                    <form onSubmit={handleAddCamera} className="form-grid">
                      <label>
                        Camera Unit
                        <input
                          type="text"
                          placeholder="e.g. KDOFAW015"
                          value={newCamera}
                          onChange={(e) => setNewCamera(e.target.value)}
                          required
                        />
                      </label>
                      <button type="submit" className="button button-primary">
                        Add Camera Unit
                      </button>
                    </form>
                  </div>

                  <div className="admin-card">
                    <h3>Add New Camera Location</h3>
                    <form onSubmit={handleAddLocation} className="form-grid">
                      <label>
                        Camera Location
                        <input
                          type="text"
                          placeholder="e.g. WAIA_TC_RED1884"
                          value={newLocation}
                          onChange={(e) => setNewLocation(e.target.value)}
                          required
                        />
                      </label>
                      <button type="submit" className="button button-primary">
                        Add Camera Location
                      </button>
                    </form>
                  </div>

                  <div className="admin-card">
                    <h3>Add Team Member</h3>
                    <form onSubmit={handleAddReviewer} className="form-grid">
                      <label>
                        Reviewer Name
                        <input
                          type="text"
                          placeholder="e.g. maddy_hartshorn"
                          value={newReviewer}
                          onChange={(e) => setNewReviewer(e.target.value)}
                          required
                        />
                      </label>
                      <button type="submit" className="button button-primary">
                        Add Member
                      </button>
                    </form>
                  </div>
                </div>
              </div>

              <div className="admin-card" style={{ marginTop: "24px" }}>
                <h3>Bulk Import / Batch Upload</h3>
                <p style={{ color: "var(--muted)", fontSize: "0.86rem", marginBottom: "16px", lineHeight: "1.4" }}>
                  Paste a list copied from Excel, Google Sheets, or a text file (one name per line). Duplicates and existing entries are filtered out automatically.
                </p>
                <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "24px" }}>
                  <div style={{ display: "grid", gap: "10px", contentVisibility: "auto" }}>
                    <label style={{ fontWeight: 800, color: "var(--muted)", display: "grid", gap: "6px" }}>
                      Batch Add Camera Locations
                      <textarea
                        rows={6}
                        placeholder={"Paste camera locations here (one per line)\ne.g.\nWAIA_TC_RED1884\nSHIP_TC_CAT01"}
                        value={bulkLocationsText}
                        onChange={(e) => setBulkLocationsText(e.target.value)}
                        style={{ marginTop: "6px", fontFamily: "monospace", minHeight: "130px" }}
                      />
                    </label>
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={handleBulkImportLocations}
                      disabled={bulkLocationsImporting || !bulkLocationsText.trim()}
                    >
                      {bulkLocationsImporting ? "Importing..." : "Import Locations"}
                    </button>
                  </div>

                  <div style={{ display: "grid", gap: "10px", contentVisibility: "auto" }}>
                    <label style={{ fontWeight: 800, color: "var(--muted)", display: "grid", gap: "6px" }}>
                      Batch Add Camera Units
                      <textarea
                        rows={6}
                        placeholder={"Paste camera units here (one per line)\ne.g.\nKDOFAW015\nKESRP001"}
                        value={bulkCamerasText}
                        onChange={(e) => setBulkCamerasText(e.target.value)}
                        style={{ marginTop: "6px", fontFamily: "monospace", minHeight: "130px" }}
                      />
                    </label>
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={handleBulkImportCameras}
                      disabled={bulkCamerasImporting || !bulkCamerasText.trim()}
                    >
                      {bulkCamerasImporting ? "Importing..." : "Import Camera Units"}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === "species_behaviors" && (
            <div className="dashboard-panel">
              <div className="form-grid" style={{ gap: "20px" }}>
                <div className="admin-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
                    <h3 style={{ margin: 0 }}>Configured Species ({choices.species.length})</h3>
                    <input
                      type="search"
                      value={speciesSearch}
                      onChange={(e) => setSpeciesSearch(e.target.value)}
                      placeholder="Filter species..."
                      style={{ padding: "5px 9px", fontSize: "0.82rem", borderRadius: "6px", border: "1px solid var(--line)", minWidth: "180px" }}
                    />
                  </div>
                  <div className="table-wrap" style={{ maxHeight: "340px" }}>
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Code</th>
                          <th>Common Name</th>
                          <th>Scientific Name</th>
                          <th>Category</th>
                          <th style={{ width: "145px", textAlign: "right" }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSpecies.map((spec) => {
                          const key = spec.id ?? spec.species_code;
                          const isEditing = editingSpeciesKey === key;
                          return (
                            <tr key={key}>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    aria-label="Edit species code"
                                    value={speciesDraft.species_code}
                                    onChange={(e) => setSpeciesDraft((d) => ({ ...d, species_code: e.target.value }))}
                                  />
                                ) : (
                                  <strong>{spec.species_code}</strong>
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    aria-label="Edit common name"
                                    value={speciesDraft.common_name}
                                    onChange={(e) => setSpeciesDraft((d) => ({ ...d, common_name: e.target.value }))}
                                  />
                                ) : (
                                  spec.common_name
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    aria-label="Edit scientific name"
                                    value={speciesDraft.scientific_name}
                                    onChange={(e) => setSpeciesDraft((d) => ({ ...d, scientific_name: e.target.value }))}
                                  />
                                ) : (
                                  spec.scientific_name || "—"
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    list="species-category-list"
                                    aria-label="Edit species category"
                                    value={speciesDraft.category}
                                    onChange={(e) => setSpeciesDraft((d) => ({ ...d, category: e.target.value }))}
                                  />
                                ) : (
                                  <span className={`pill-badge ${categoryBadgeClass(spec.category)}`}>
                                    {formatCategoryLabel(spec.category)}
                                  </span>
                                )}
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <div className="row-action-links">
                                  {isEditing ? (
                                    <>
                                      <button type="button" className="edit-text-button" onClick={() => void handleSaveSpeciesEdit(spec)}>
                                        Save
                                      </button>
                                      <button type="button" className="danger-text-button" onClick={() => setEditingSpeciesKey(null)}>
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className="edit-text-button"
                                        onClick={() => {
                                          setEditingSpeciesKey(key);
                                          setSpeciesDraft({ ...spec });
                                        }}
                                      >
                                        Edit
                                      </button>
                                      <button type="button" className="danger-text-button" onClick={() => void handleDeleteSpecies(spec)}>
                                        Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredSpecies.length === 0 && (
                          <tr>
                            <td colSpan={5} style={{ color: "var(--muted)" }}>No species match.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <EditableListCard
                  title={`Configured Behaviors (${choices.behaviors.length})`}
                  columnHeader="Behavior"
                  items={choices.behaviors.map((b) => ({ id: b.id, value: b.name }))}
                  emptyMessage="No behaviors configured."
                  onSaveEdit={(item, nextValue) => updateLookupItem("behaviors", "name", item, nextValue, "Behavior")}
                  onDelete={(item) => deleteLookupItem("behaviors", "name", item, "Behavior")}
                />

                <div className="admin-card">
                  <h3>Age Codes ({choices.ages.length})</h3>
                  <div className="table-wrap" style={{ maxHeight: "220px" }}>
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Code</th>
                          <th>Age</th>
                          <th style={{ width: "145px", textAlign: "right" }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {choices.ages.map((item) => {
                          const key = item.id ?? item.code;
                          const isEditing = editingAgeKey === key;
                          return (
                            <tr key={key}>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    aria-label="Edit age code"
                                    value={ageDraft.code}
                                    onChange={(e) => setAgeDraft((d) => ({ ...d, code: e.target.value }))}
                                  />
                                ) : (
                                  <strong>{item.code}</strong>
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    aria-label="Edit age label"
                                    value={ageDraft.age}
                                    onChange={(e) => setAgeDraft((d) => ({ ...d, age: e.target.value }))}
                                  />
                                ) : (
                                  item.age
                                )}
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <div className="row-action-links">
                                  {isEditing ? (
                                    <>
                                      <button type="button" className="edit-text-button" onClick={() => void handleSaveAgeEdit(item)}>
                                        Save
                                      </button>
                                      <button type="button" className="danger-text-button" onClick={() => setEditingAgeKey(null)}>
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className="edit-text-button"
                                        onClick={() => {
                                          setEditingAgeKey(key);
                                          setAgeDraft({ ...item });
                                        }}
                                      >
                                        Edit
                                      </button>
                                      <button type="button" className="danger-text-button" onClick={() => void handleDeleteAge(item)}>
                                        Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {choices.ages.length === 0 && (
                          <tr>
                            <td colSpan={3} style={{ color: "var(--muted)" }}>No age codes configured.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="admin-card">
                  <h3>Banded Options ({choices.banded.length})</h3>
                  <div className="table-wrap" style={{ maxHeight: "220px" }}>
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Banded</th>
                          <th>Notes</th>
                          <th style={{ width: "145px", textAlign: "right" }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {choices.banded.map((item) => {
                          const key = item.id ?? item.banded;
                          const isEditing = editingBandedKey === key;
                          return (
                            <tr key={key}>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    aria-label="Edit banded value"
                                    value={bandedDraft.banded}
                                    onChange={(e) => setBandedDraft((d) => ({ ...d, banded: e.target.value }))}
                                  />
                                ) : (
                                  <strong>{item.banded}</strong>
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    className="table-inline-input"
                                    aria-label="Edit banded notes"
                                    value={bandedDraft.notes}
                                    onChange={(e) => setBandedDraft((d) => ({ ...d, notes: e.target.value }))}
                                  />
                                ) : (
                                  item.notes || "—"
                                )}
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <div className="row-action-links">
                                  {isEditing ? (
                                    <>
                                      <button type="button" className="edit-text-button" onClick={() => void handleSaveBandedEdit(item)}>
                                        Save
                                      </button>
                                      <button type="button" className="danger-text-button" onClick={() => setEditingBandedKey(null)}>
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className="edit-text-button"
                                        onClick={() => {
                                          setEditingBandedKey(key);
                                          setBandedDraft({ ...item });
                                        }}
                                      >
                                        Edit
                                      </button>
                                      <button type="button" className="danger-text-button" onClick={() => void handleDeleteBanded(item)}>
                                        Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {choices.banded.length === 0 && (
                          <tr>
                            <td colSpan={3} style={{ color: "var(--muted)" }}>No banded options configured.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <EditableListCard
                  title={`Quality Flags (${choices.qualities.length})`}
                  columnHeader="Quality"
                  items={choices.qualities.map((q) => ({ id: q.id, value: q.quality }))}
                  emptyMessage="No quality flags configured."
                  onSaveEdit={(item, nextValue) => updateLookupItem("quality", "quality", item, nextValue, "Quality Flag")}
                  onDelete={(item) => deleteLookupItem("quality", "quality", item, "Quality Flag")}
                />
              </div>

              <div className="form-grid" style={{ gap: "20px" }}>
                <div className="admin-card">
                  <h3>Add Species</h3>
                  <form onSubmit={handleAddSpecies} className="form-grid">
                    <label>
                      Species Code
                      <input
                        type="text"
                        placeholder="e.g. NESH"
                        value={newSpeciesCode}
                        onChange={(e) => setNewSpeciesCode(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Common Name
                      <input
                        type="text"
                        placeholder="e.g. newells_shearwater"
                        value={newSpeciesCommon}
                        onChange={(e) => setNewSpeciesCommon(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Scientific Name
                      <input
                        type="text"
                        placeholder="e.g. puffinus_newelli"
                        value={newSpeciesScientific}
                        onChange={(e) => setNewSpeciesScientific(e.target.value)}
                      />
                    </label>
                    <label>
                      Category
                      <input
                        type="text"
                        list="species-category-list"
                        placeholder="e.g. seabird, native_bird, predator"
                        value={newSpeciesCategory}
                        onChange={(e) => setNewSpeciesCategory(e.target.value)}
                        required
                      />
                      <datalist id="species-category-list">
                        {availableCategories.map((cat) => (
                          <option key={cat} value={cat} />
                        ))}
                      </datalist>
                    </label>
                    <button type="submit" className="button button-primary">
                      Add Species
                    </button>
                  </form>
                </div>

                <div className="admin-card">
                  <h3>Add Behavior</h3>
                  <form onSubmit={handleAddBehavior} className="form-grid">
                    <label>
                      Behavior Name
                      <input
                        type="text"
                        placeholder="e.g. incubating"
                        value={newBehaviorName}
                        onChange={(e) => setNewBehaviorName(e.target.value)}
                        required
                      />
                    </label>
                    <button type="submit" className="button button-primary">
                      Add Behavior
                    </button>
                  </form>
                </div>

                <div className="admin-card">
                  <h3>Add Age Code</h3>
                  <form onSubmit={handleAddAge} className="form-grid">
                    <label>
                      Code
                      <input
                        type="text"
                        placeholder="e.g. AHY"
                        value={newAgeCode}
                        onChange={(e) => setNewAgeCode(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Age Label
                      <input
                        type="text"
                        placeholder="e.g. after_hatch_year"
                        value={newAgeLabel}
                        onChange={(e) => setNewAgeLabel(e.target.value)}
                        required
                      />
                    </label>
                    <button type="submit" className="button button-primary">
                      Add Age Code
                    </button>
                  </form>
                </div>

                <div className="admin-card">
                  <h3>Add Banded Option</h3>
                  <form onSubmit={handleAddBanded} className="form-grid">
                    <label>
                      Banded Value
                      <input
                        type="text"
                        placeholder="e.g. right_leg"
                        value={newBandedValue}
                        onChange={(e) => setNewBandedValue(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Notes
                      <input
                        type="text"
                        placeholder="Optional guidance"
                        value={newBandedNotes}
                        onChange={(e) => setNewBandedNotes(e.target.value)}
                      />
                    </label>
                    <button type="submit" className="button button-primary">
                      Add Banded Option
                    </button>
                  </form>
                </div>

                <div className="admin-card">
                  <h3>Add Quality Flag</h3>
                  <form onSubmit={handleAddQuality} className="form-grid">
                    <label>
                      Quality Flag
                      <input
                        type="text"
                        placeholder="e.g. blurry_lens"
                        value={newQualityValue}
                        onChange={(e) => setNewQualityValue(e.target.value)}
                        required
                      />
                    </label>
                    <button type="submit" className="button button-primary">
                      Add Quality Flag
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {activeTab === "templates" && (
            <div className="dashboard-panel">
              <div className="admin-card">
                <h3>Annotation Templates ({choices.templates.length})</h3>
                <div className="table-wrap" style={{ maxHeight: "540px" }}>
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Label</th>
                        <th>Category</th>
                        <th>Species</th>
                        <th>Age</th>
                        <th>Behavior</th>
                        <th>Banded</th>
                        <th>Notes</th>
                        <th style={{ width: "145px", textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {choices.templates.map((temp) => {
                        const key = temp.id ?? temp.label;
                        const isEditing = editingTemplateKey === key;
                        const matchedCat = speciesByCode.get(temp.species)?.category ?? "";
                        return (
                          <tr key={key}>
                            <td>
                              {isEditing ? (
                                <input
                                  className="table-inline-input"
                                  aria-label="Edit template label"
                                  value={templateDraft.label}
                                  onChange={(e) => setTemplateDraft((d) => ({ ...d, label: e.target.value }))}
                                />
                              ) : (
                                <strong>{temp.label}</strong>
                              )}
                            </td>
                            <td>
                              {matchedCat ? (
                                <span className={`pill-badge ${categoryBadgeClass(matchedCat)}`}>
                                  {formatCategoryLabel(matchedCat)}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <select
                                  className="table-inline-input"
                                  aria-label="Edit template species"
                                  value={templateDraft.species}
                                  onChange={(e) => setTemplateDraft((d) => ({ ...d, species: e.target.value }))}
                                >
                                  {choices.species.map((s) => (
                                    <option key={s.species_code} value={s.species_code}>
                                      {s.species_code}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                temp.species
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <select
                                  className="table-inline-input"
                                  aria-label="Edit template age"
                                  value={templateDraft.age}
                                  onChange={(e) => setTemplateDraft((d) => ({ ...d, age: e.target.value }))}
                                >
                                  {choices.ages.map((a) => (
                                    <option key={a.code} value={a.code}>
                                      {a.code}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                temp.age
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <select
                                  className="table-inline-input"
                                  aria-label="Edit template behavior"
                                  value={templateDraft.behavior}
                                  onChange={(e) => setTemplateDraft((d) => ({ ...d, behavior: e.target.value }))}
                                >
                                  {choices.behaviors.map((b) => (
                                    <option key={b.name} value={b.name}>
                                      {b.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                temp.behavior
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <select
                                  className="table-inline-input"
                                  aria-label="Edit template banded"
                                  value={templateDraft.banded}
                                  onChange={(e) => setTemplateDraft((d) => ({ ...d, banded: e.target.value }))}
                                >
                                  {choices.banded.map((b) => (
                                    <option key={b.banded} value={b.banded}>
                                      {b.banded}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                temp.banded
                              )}
                            </td>
                            <td style={{ maxWidth: "180px" }}>
                              {isEditing ? (
                                <input
                                  className="table-inline-input"
                                  aria-label="Edit template notes"
                                  value={templateDraft.notes || ""}
                                  onChange={(e) => setTemplateDraft((d) => ({ ...d, notes: e.target.value }))}
                                />
                              ) : (
                                <span title={temp.notes || ""}>{temp.notes || "—"}</span>
                              )}
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <div className="row-action-links">
                                {isEditing ? (
                                  <>
                                    <button type="button" className="edit-text-button" onClick={() => void handleSaveTemplateEdit(temp)}>
                                      Save
                                    </button>
                                    <button type="button" className="danger-text-button" onClick={() => setEditingTemplateKey(null)}>
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="edit-text-button"
                                      onClick={() => {
                                        setEditingTemplateKey(key);
                                        setTemplateDraft({ ...temp, notes: temp.notes || "" });
                                      }}
                                    >
                                      Edit
                                    </button>
                                    <button type="button" className="danger-text-button" onClick={() => void handleDeleteTemplate(temp)}>
                                      Delete
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {choices.templates.length === 0 && (
                        <tr>
                          <td colSpan={8} style={{ color: "var(--muted)" }}>No templates configured.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="admin-card">
                <h3>Create New Template</h3>
                <form onSubmit={handleAddTemplate} className="form-grid">
                  <label>
                    Select Species
                    <select value={newTemplateSpecies} onChange={(e) => setNewTemplateSpecies(e.target.value)} required>
                      <option value="">-- Choose Species --</option>
                      {choices.species.map((s) => (
                        <option key={s.species_code} value={s.species_code}>
                          {s.species_code} — {s.common_name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Select Age
                    <select value={newTemplateAge} onChange={(e) => setNewTemplateAge(e.target.value)} required>
                      <option value="">-- Choose Age --</option>
                      {choices.ages.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} — {a.age}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Select Behavior
                    <select value={newTemplateBehavior} onChange={(e) => setNewTemplateBehavior(e.target.value)} required>
                      <option value="">-- Choose Behavior --</option>
                      {choices.behaviors.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Select Banded
                    <select value={newTemplateBanded} onChange={(e) => setNewTemplateBanded(e.target.value)} required>
                      <option value="">-- Choose Banded --</option>
                      {choices.banded.map((b) => (
                        <option key={b.banded} value={b.banded}>
                          {b.banded}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Template Label (optional)
                    <input
                      type="text"
                      placeholder="Auto-generated if left blank"
                      value={newTemplateLabel}
                      onChange={(e) => setNewTemplateLabel(e.target.value)}
                    />
                  </label>

                  <label>
                    Notes (optional)
                    <input
                      type="text"
                      placeholder="Optional note"
                      value={newTemplateNotes}
                      onChange={(e) => setNewTemplateNotes(e.target.value)}
                    />
                  </label>

                  <button type="submit" className="button button-primary">
                    Create Template
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === "annotations" && (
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
                    onChange={(e) => setAnnotationSearch(e.target.value)}
                    style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)" }}
                  />
                  <select
                    value={filterCameraUnit}
                    onChange={(e) => setFilterCameraUnit(e.target.value)}
                    style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)" }}
                  >
                    <option value="">All Camera Units</option>
                    {choices.cameras.map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                  <select
                    value={filterCameraLocation}
                    onChange={(e) => setFilterCameraLocation(e.target.value)}
                    style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)" }}
                  >
                    <option value="">All Camera Locations</option>
                    {choices.locations.map((l) => (
                      <option key={l.name} value={l.name}>{l.name}</option>
                    ))}
                  </select>
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    style={{ padding: "6px 10px", fontSize: "0.85rem", borderRadius: "6px", border: "1px solid var(--line)" }}
                  >
                    <option value="">All Categories</option>
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>{formatCategoryLabel(cat)}</option>
                    ))}
                    <option value="quality">Quality</option>
                  </select>
                  <label>
                    Retrieval date filter
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(event) => {
                        const date = event.target.value;
                        setAnnotationQuery((prev) => ({ ...prev, date, cursors: [null] }));
                      }}
                    />
                  </label>
                  <button
                    className="button button-primary"
                    type="button"
                    onClick={openNewAnnotationModal}
                    style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                  >
                    Add Annotation
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={handleExportAnnotationsCsv}
                    disabled={!annotationsList.length || exportingAnnotations || annotationsLoading}
                    style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                  >
                    {exportingAnnotations ? "Exporting…" : "Export CSV"}
                  </button>
                </div>
              </div>

              <div className="topbar-actions" aria-label="Annotation pages">
                <button
                  className="button"
                  type="button"
                  disabled={annotationQuery.cursors.length === 1 || annotationsLoading}
                  onClick={() => setAnnotationQuery((prev) => ({ ...prev, cursors: prev.cursors.slice(0, -1) }))}
                >
                  Previous page
                </button>
                <span aria-live="polite">{annotationsLoading ? "Loading annotations…" : `Page ${annotationQuery.cursors.length}`}</span>
                <button
                  className="button"
                  type="button"
                  disabled={!hasNextPage || annotationsLoading}
                  onClick={() =>
                    setAnnotationQuery((prev) => ({ ...prev, cursors: [...prev.cursors, annotationsList[annotationsList.length - 1]] }))
                  }
                >
                  Next page
                </button>
              </div>
              <div className="table-wrap" style={{ maxHeight: "550px", overflowY: "auto" }}>
                <table className="admin-table">
                  <thead>
                    <tr>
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
                          <strong>{anno.start_filename}</strong>
                          {anno.is_single_image === "false" && anno.end_filename !== anno.start_filename && (
                            <span style={{ color: "var(--muted)", fontSize: "0.8rem", display: "block" }}>
                              &rarr; {anno.end_filename}
                            </span>
                          )}
                        </td>
                        <td>{anno.camera_location} / {anno.camera_unit}</td>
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
                              onClick={() => openEditAnnotationModal(anno)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="danger-text-button"
                              onClick={() => void handleDeleteAnnotation(anno.id)}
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
                        <td colSpan={11} style={{ textAlign: "center", color: "var(--muted)", padding: "24px" }}>
                          No annotations found in the database. Annotate images in the workspace or click Add Annotation.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === "audit_trail" && (
            <div className="admin-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "14px", marginBottom: "16px" }}>
                <div>
                  <h3 style={{ margin: 0 }}>Activity & Audit Trail ({filteredAuditLogs.length})</h3>
                  <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: "0.85rem" }}>
                    Full history of who created, modified, or deleted records in the database.
                  </p>
                </div>
                <button
                  className="button"
                  onClick={handleExportAuditCsv}
                  disabled={filteredAuditLogs.length === 0}
                  type="button"
                >
                  Export Audit CSV
                </button>
              </div>

              <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", marginBottom: "16px", background: "rgba(0,0,0,0.02)", padding: "12px", borderRadius: "8px" }}>
                <input
                  type="search"
                  placeholder="Search user, action, summary..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  style={{ minHeight: "38px" }}
                />
                <select
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  style={{ minHeight: "38px" }}
                >
                  <option value="">All Actions</option>
                  <option value="CREATE">CREATE</option>
                  <option value="UPDATE">UPDATE</option>
                  <option value="DELETE">DELETE</option>
                </select>
                <select
                  value={auditTableFilter}
                  onChange={(e) => setAuditTableFilter(e.target.value)}
                  style={{ minHeight: "38px" }}
                >
                  <option value="">All Categories / Tables</option>
                  <option value="annotations">Annotations</option>
                  <option value="cameras">Camera Units</option>
                  <option value="site_locations">Camera Locations</option>
                  <option value="species">Species</option>
                  <option value="behaviors">Behaviors</option>
                  <option value="age">Age</option>
                  <option value="banded">Banded</option>
                  <option value="quality">Quality</option>
                  <option value="team_members">Team Members</option>
                  <option value="templates">Templates</option>
                </select>
                <select
                  value={auditUserFilter}
                  onChange={(e) => setAuditUserFilter(e.target.value)}
                  style={{ minHeight: "38px" }}
                >
                  <option value="">All Users</option>
                  {uniqueAuditUsers.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div className="table-wrap" style={{ maxHeight: "550px", overflowY: "auto" }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th style={{ width: "160px" }}>Timestamp</th>
                      <th style={{ width: "130px" }}>User</th>
                      <th style={{ width: "90px" }}>Action</th>
                      <th style={{ width: "130px" }}>Target</th>
                      <th>Summary</th>
                      <th style={{ width: "80px", textAlign: "right" }}>Data</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>
                          {log.created_at ? new Date(log.created_at).toLocaleString() : "—"}
                        </td>
                        <td>
                          <span className="pill-badge user">
                            {log.user_name}
                          </span>
                        </td>
                        <td>
                          <span className={`pill-badge ${log.action.toLowerCase()}`}>
                            {log.action}
                          </span>
                        </td>
                        <td><strong>{log.table_name}</strong></td>
                        <td>{log.summary}</td>
                        <td style={{ textAlign: "right" }}>
                          {(log.old_data || log.new_data) && (
                            <button
                              className="button"
                              style={{ padding: "3px 8px", fontSize: "0.75rem", minHeight: "unset" }}
                              onClick={() => setViewingLogDetails(log)}
                              type="button"
                            >
                              View
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredAuditLogs.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: "24px" }}>
                          {auditLogs.length === 0
                            ? "No audit records logged yet. Operations will be recorded here automatically."
                            : "No activity logs match the selected filters."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {annotationModalOpen && (
        <div className="modal-backdrop" onClick={() => setAnnotationModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "680px", width: "95%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0 }}>{annotationForm.id ? "Edit Annotation" : "Add Annotation"}</h3>
              <button
                className="icon-button"
                onClick={() => setAnnotationModalOpen(false)}
                type="button"
                aria-label="Close annotation form"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveAnnotationForm} className="form-grid">
              <div className="inline-fields">
                <label>
                  Start Filename
                  <input
                    type="text"
                    value={annotationForm.start_filename}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, start_filename: e.target.value }))}
                    required
                  />
                </label>
                <label>
                  End Filename
                  <input
                    type="text"
                    value={annotationForm.end_filename}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, end_filename: e.target.value }))}
                    required
                  />
                </label>
              </div>
              <div className="inline-fields">
                <label>
                  Camera Location
                  <input
                    type="text"
                    list="modal-location-list"
                    value={annotationForm.camera_location}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, camera_location: e.target.value }))}
                    required
                  />
                  <datalist id="modal-location-list">
                    {choices.locations.map((l) => (
                      <option key={l.name} value={l.name} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Camera Unit
                  <input
                    type="text"
                    list="modal-camera-list"
                    value={annotationForm.camera_unit}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, camera_unit: e.target.value }))}
                    required
                  />
                  <datalist id="modal-camera-list">
                    {choices.cameras.map((c) => (
                      <option key={c.name} value={c.name} />
                    ))}
                  </datalist>
                </label>
              </div>
              <div className="inline-fields">
                <label>
                  Retrieval Date
                  <input
                    type="date"
                    value={annotationForm.retrieval_date}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, retrieval_date: e.target.value }))}
                    required
                  />
                </label>
                <label>
                  Category
                  <input
                    type="text"
                    list="species-category-list"
                    value={annotationForm.category}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, category: e.target.value }))}
                  />
                </label>
              </div>
              <div className="inline-fields">
                <label>
                  Species
                  <input
                    type="text"
                    list="modal-species-list"
                    value={annotationForm.species}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, species: e.target.value }))}
                  />
                  <datalist id="modal-species-list">
                    {choices.species.map((s) => (
                      <option key={s.species_code} value={s.species_code} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Behavior
                  <input
                    type="text"
                    list="modal-behavior-list"
                    value={annotationForm.behavior}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, behavior: e.target.value }))}
                  />
                  <datalist id="modal-behavior-list">
                    {choices.behaviors.map((b) => (
                      <option key={b.name} value={b.name} />
                    ))}
                  </datalist>
                </label>
              </div>
              <div className="inline-fields">
                <label>
                  Age
                  <input
                    type="text"
                    list="modal-age-list"
                    value={annotationForm.age}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, age: e.target.value }))}
                  />
                  <datalist id="modal-age-list">
                    {choices.ages.map((a) => (
                      <option key={a.code} value={a.code} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Banded
                  <input
                    type="text"
                    list="modal-banded-list"
                    value={annotationForm.banded}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, banded: e.target.value }))}
                  />
                  <datalist id="modal-banded-list">
                    {choices.banded.map((b) => (
                      <option key={b.banded} value={b.banded} />
                    ))}
                  </datalist>
                </label>
              </div>
              <div className="inline-fields">
                <label>
                  Quality
                  <input
                    type="text"
                    list="modal-quality-list"
                    value={annotationForm.quality}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, quality: e.target.value }))}
                  />
                  <datalist id="modal-quality-list">
                    {choices.qualities.map((q) => (
                      <option key={q.quality} value={q.quality} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Reviewer Name
                  <input
                    type="text"
                    list="admin-user-list"
                    value={annotationForm.reviewer_name}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, reviewer_name: e.target.value }))}
                    required
                  />
                </label>
              </div>
              <div className="inline-fields">
                <label>
                  Sequence Start Time
                  <input
                    type="text"
                    value={annotationForm.sequence_start_time}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, sequence_start_time: e.target.value }))}
                  />
                </label>
                <label>
                  Sequence End Time
                  <input
                    type="text"
                    value={annotationForm.sequence_end_time}
                    onChange={(e) => setAnnotationForm((f) => ({ ...f, sequence_end_time: e.target.value }))}
                  />
                </label>
              </div>
              <label>
                Notes
                <textarea
                  rows={3}
                  value={annotationForm.notes}
                  onChange={(e) => setAnnotationForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </label>
              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button className="button" type="button" onClick={() => setAnnotationModalOpen(false)}>
                  Cancel
                </button>
                <button className="button button-primary" type="submit" disabled={savingAnnotation}>
                  {savingAnnotation ? "Saving..." : annotationForm.id ? "Save Changes" : "Create Annotation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewingLogDetails && (
        <div className="modal-backdrop" onClick={() => setViewingLogDetails(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "600px", width: "90%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0 }}>Audit Entry Details</h3>
              <button
                className="icon-button"
                onClick={() => setViewingLogDetails(null)}
                type="button"
                aria-label="Close audit entry details"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <p><strong>Action:</strong> {viewingLogDetails.action} on <code>{viewingLogDetails.table_name}</code> by <strong>{viewingLogDetails.user_name}</strong></p>
            <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
              {viewingLogDetails.created_at ? new Date(viewingLogDetails.created_at).toLocaleString() : "—"}
            </p>
            <p>{viewingLogDetails.summary}</p>
            {viewingLogDetails.old_data && (
              <div style={{ marginTop: "12px" }}>
                <strong>Previous Data:</strong>
                <pre style={{ background: "rgba(0,0,0,0.05)", padding: "10px", borderRadius: "6px", fontSize: "0.8rem", overflowX: "auto" }}>
                  {JSON.stringify(viewingLogDetails.old_data, null, 2)}
                </pre>
              </div>
            )}
            {viewingLogDetails.new_data && (
              <div style={{ marginTop: "12px" }}>
                <strong>New Data:</strong>
                <pre style={{ background: "rgba(0,0,0,0.05)", padding: "10px", borderRadius: "6px", fontSize: "0.8rem", overflowX: "auto" }}>
                  {JSON.stringify(viewingLogDetails.new_data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
