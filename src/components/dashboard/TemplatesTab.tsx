"use client";

import { useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { logAuditEvent } from "@/lib/audit-logger";
import {
  buildTemplateLabel,
  formatCategoryLabel,
  type AnnotationTemplate,
  type DynamicChoices,
  type SpeciesItem,
} from "@/lib/annotation-data";
import { categoryBadgeClass } from "./types";

interface TemplatesTabProps {
  choices: DynamicChoices;
  speciesByCode: Map<string, SpeciesItem>;
  adminUser: string;
  onRefreshTables: (tables: readonly string[]) => void;
  onFeedback: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
  onClearError: () => void;
  onSetErrorMessage: (msg: string) => void;
}

export function TemplatesTab({
  choices,
  speciesByCode,
  adminUser,
  onRefreshTables,
  onFeedback,
  onError,
  onClearError,
  onSetErrorMessage,
}: TemplatesTabProps) {
  const [newTemplateLabel, setNewTemplateLabel] = useState("");
  const [newTemplateSpecies, setNewTemplateSpecies] = useState("");
  const [newTemplateAge, setNewTemplateAge] = useState("");
  const [newTemplateBehavior, setNewTemplateBehavior] = useState("");
  const [newTemplateBanded, setNewTemplateBanded] = useState("no");
  const [newTemplateNotes, setNewTemplateNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingTemplateKey, setEditingTemplateKey] = useState<string | null>(null);
  const [templateDraft, setTemplateDraft] = useState<AnnotationTemplate>({
    label: "",
    species: "",
    age: "",
    behavior: "",
    banded: "no",
    notes: "",
  });

  const ageCodes = useMemo(() => new Set(choices.ages.map((a) => a.code)), [choices.ages]);
  const behaviorNames = useMemo(() => new Set(choices.behaviors.map((b) => b.name)), [choices.behaviors]);
  const bandedValues = useMemo(() => new Set(choices.banded.map((b) => b.banded)), [choices.banded]);

  async function handleAddTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!newTemplateSpecies || !newTemplateAge || !newTemplateBehavior || !newTemplateBanded) {
      onSetErrorMessage("Please select species, age, behavior, and banded values for the template.");
      return;
    }
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Template "${label}" created.`);
      onRefreshTables(["templates", "audit_logs"]);
    } catch (err) {
      onError(err, "Error creating template.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTemplateEdit(original: AnnotationTemplate) {
    if (saving) return;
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
    setSaving(true);
    try {
      onClearError();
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
      onFeedback(`Template "${label}" updated.`);
      onRefreshTables(["templates", "audit_logs"]);
    } catch (err) {
      onError(err, "Error updating template.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTemplate(temp: AnnotationTemplate) {
    if (!confirm(`Are you sure you want to delete template "${temp.label}"?`)) return;
    try {
      onClearError();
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
      onFeedback("Template deleted.");
      onRefreshTables(["templates", "audit_logs"]);
    } catch (err) {
      onError(err, "Error deleting template.");
    }
  }

  return (
    <div className="dashboard-panel">
      <div className="admin-card">
        <h3>Annotation Templates ({choices.templates.length})</h3>
        <div className="table-wrap" style={{ maxHeight: "540px" }}>
          <table className="admin-table admin-table--medium">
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
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSaveTemplateEdit(temp);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setEditingTemplateKey(null);
                            }
                          }}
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
                          {templateDraft.species && !speciesByCode.has(templateDraft.species) && (
                            <option value={templateDraft.species}>{templateDraft.species}</option>
                          )}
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
                          {templateDraft.age && !ageCodes.has(templateDraft.age) && (
                            <option value={templateDraft.age}>{templateDraft.age}</option>
                          )}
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
                          {templateDraft.behavior && !behaviorNames.has(templateDraft.behavior) && (
                            <option value={templateDraft.behavior}>{templateDraft.behavior}</option>
                          )}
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
                          {templateDraft.banded && !bandedValues.has(templateDraft.banded) && (
                            <option value={templateDraft.banded}>{templateDraft.banded}</option>
                          )}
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
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSaveTemplateEdit(temp);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setEditingTemplateKey(null);
                            }
                          }}
                        />
                      ) : (
                        <span title={temp.notes || ""}>{temp.notes || "—"}</span>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="row-action-links">
                        {isEditing ? (
                          <>
                            <button type="button" className="edit-text-button" disabled={saving} onClick={() => void handleSaveTemplateEdit(temp)}>
                              Save
                            </button>
                            <button type="button" className="danger-text-button" disabled={saving} onClick={() => setEditingTemplateKey(null)}>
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
                  {s.species_code} — {formatCategoryLabel(s.common_name)}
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
                  {a.code} — {a.age.replaceAll("_", " ")}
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

          <button type="submit" className="button button-primary" disabled={saving}>
            Create Template
          </button>
        </form>
      </div>
    </div>
  );
}
