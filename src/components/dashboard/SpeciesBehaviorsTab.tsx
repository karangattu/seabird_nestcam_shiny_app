"use client";

import { useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { logAuditEvent } from "@/lib/audit-logger";
import type { ChoiceTable } from "@/lib/choices";
import {
  formatCategoryLabel,
  type AgeItem,
  type BandedItem,
  type DynamicChoices,
  type SpeciesItem,
} from "@/lib/annotation-data";
import { EditableListCard, type EditableListItem } from "@/components/EditableListCard";
import { categoryBadgeClass } from "./types";

interface SpeciesBehaviorsTabProps {
  choices: DynamicChoices;
  availableCategories: string[];
  adminUser: string;
  onUpdateLookupItem: (table: ChoiceTable, column: string, item: EditableListItem, nextValue: string, label: string) => Promise<boolean>;
  onDeleteLookupItem: (table: ChoiceTable, column: string, item: EditableListItem, label: string) => Promise<void>;
  onRefreshTables: (tables: readonly string[]) => void;
  onFeedback: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
  onClearError: () => void;
}

export function SpeciesBehaviorsTab({
  choices,
  availableCategories,
  adminUser,
  onUpdateLookupItem,
  onDeleteLookupItem,
  onRefreshTables,
  onFeedback,
  onError,
  onClearError,
}: SpeciesBehaviorsTabProps) {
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
  const [saving, setSaving] = useState(false);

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

  async function handleAddSpecies(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const species_code = newSpeciesCode.trim().toUpperCase();
    const common_name = newSpeciesCommon.trim();
    const scientific_name = newSpeciesScientific.trim();
    const category = newSpeciesCategory.trim();
    if (!species_code || !common_name || !category) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Species "${species_code}" added.`);
      onRefreshTables(["species", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding species.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSpeciesEdit(original: SpeciesItem) {
    if (saving) return;
    const payload = {
      species_code: speciesDraft.species_code.trim().toUpperCase(),
      common_name: speciesDraft.common_name.trim(),
      scientific_name: speciesDraft.scientific_name.trim(),
      category: speciesDraft.category.trim(),
    };
    if (!payload.species_code || !payload.common_name || !payload.category) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Species "${payload.species_code}" updated.`);
      onRefreshTables(["species", "audit_logs"]);
    } catch (err) {
      onError(err, "Error updating species.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSpecies(spec: SpeciesItem) {
    if (!confirm(`Are you sure you want to delete species "${spec.species_code}"?`)) return;
    try {
      onClearError();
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
      onFeedback("Species deleted.");
      onRefreshTables(["species", "audit_logs"]);
    } catch (err) {
      onError(err, "Error deleting species.");
    }
  }

  async function handleAddBehavior(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const name = newBehaviorName.trim();
    if (!name) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Behavior "${name}" added.`);
      onRefreshTables(["behaviors", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding behavior.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddAge(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const age = newAgeLabel.trim();
    const code = newAgeCode.trim().toUpperCase();
    if (!age || !code) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Age "${code}" added.`);
      onRefreshTables(["age", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding age.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAgeEdit(original: AgeItem) {
    if (saving) return;
    const payload = { age: ageDraft.age.trim(), code: ageDraft.code.trim().toUpperCase() };
    if (!payload.age || !payload.code) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Age "${payload.code}" updated.`);
      onRefreshTables(["age", "audit_logs"]);
    } catch (err) {
      onError(err, "Error updating age.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAge(item: AgeItem) {
    if (!confirm(`Are you sure you want to delete age "${item.code}"?`)) return;
    try {
      onClearError();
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
      onFeedback("Age deleted.");
      onRefreshTables(["age", "audit_logs"]);
    } catch (err) {
      onError(err, "Error deleting age.");
    }
  }

  async function handleAddBanded(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const banded = newBandedValue.trim();
    const notes = newBandedNotes.trim();
    if (!banded) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Banded option "${banded}" added.`);
      onRefreshTables(["banded", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding banded option.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveBandedEdit(original: BandedItem) {
    if (saving) return;
    const payload = { banded: bandedDraft.banded.trim(), notes: bandedDraft.notes.trim() || null };
    if (!payload.banded) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Banded option "${payload.banded}" updated.`);
      onRefreshTables(["banded", "audit_logs"]);
    } catch (err) {
      onError(err, "Error updating banded option.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBanded(item: BandedItem) {
    if (!confirm(`Are you sure you want to delete banded option "${item.banded}"?`)) return;
    try {
      onClearError();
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
      onFeedback("Banded option deleted.");
      onRefreshTables(["banded", "audit_logs"]);
    } catch (err) {
      onError(err, "Error deleting banded option.");
    }
  }

  async function handleAddQuality(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const quality = newQualityValue.trim();
    if (!quality) return;
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Quality flag "${quality}" added.`);
      onRefreshTables(["quality", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding quality flag.");
    } finally {
      setSaving(false);
    }
  }

  function handleInlineKeyDown(event: React.KeyboardEvent, onSave: () => void, onCancel: () => void) {
    if (event.key === "Enter") {
      event.preventDefault();
      onSave();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  return (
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
              style={{ padding: "5px 9px", fontSize: "0.82rem", borderRadius: "6px", border: "1px solid var(--line)", minWidth: "180px", background: "var(--surface)", color: "var(--ink)" }}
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveSpeciesEdit(spec), () => setEditingSpeciesKey(null))}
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveSpeciesEdit(spec), () => setEditingSpeciesKey(null))}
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveSpeciesEdit(spec), () => setEditingSpeciesKey(null))}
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveSpeciesEdit(spec), () => setEditingSpeciesKey(null))}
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
                              <button type="button" className="edit-text-button" disabled={saving} onClick={() => void handleSaveSpeciesEdit(spec)}>
                                Save
                              </button>
                              <button type="button" className="danger-text-button" disabled={saving} onClick={() => setEditingSpeciesKey(null)}>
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
          onSaveEdit={(item, nextValue) => onUpdateLookupItem("behaviors", "name", item, nextValue, "Behavior")}
          onDelete={(item) => onDeleteLookupItem("behaviors", "name", item, "Behavior")}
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveAgeEdit(item), () => setEditingAgeKey(null))}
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveAgeEdit(item), () => setEditingAgeKey(null))}
                          />
                        ) : (
                          item.age
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="row-action-links">
                          {isEditing ? (
                            <>
                              <button type="button" className="edit-text-button" disabled={saving} onClick={() => void handleSaveAgeEdit(item)}>
                                Save
                              </button>
                              <button type="button" className="danger-text-button" disabled={saving} onClick={() => setEditingAgeKey(null)}>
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveBandedEdit(item), () => setEditingBandedKey(null))}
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
                            onKeyDown={(e) => handleInlineKeyDown(e, () => void handleSaveBandedEdit(item), () => setEditingBandedKey(null))}
                          />
                        ) : (
                          item.notes || "—"
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="row-action-links">
                          {isEditing ? (
                            <>
                              <button type="button" className="edit-text-button" disabled={saving} onClick={() => void handleSaveBandedEdit(item)}>
                                Save
                              </button>
                              <button type="button" className="danger-text-button" disabled={saving} onClick={() => setEditingBandedKey(null)}>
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
          onSaveEdit={(item, nextValue) => onUpdateLookupItem("quality", "quality", item, nextValue, "Quality Flag")}
          onDelete={(item) => onDeleteLookupItem("quality", "quality", item, "Quality Flag")}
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
            <button type="submit" className="button button-primary" disabled={saving}>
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
            <button type="submit" className="button button-primary" disabled={saving}>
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
            <button type="submit" className="button button-primary" disabled={saving}>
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
            <button type="submit" className="button button-primary" disabled={saving}>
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
            <button type="submit" className="button button-primary" disabled={saving}>
              Add Quality Flag
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
