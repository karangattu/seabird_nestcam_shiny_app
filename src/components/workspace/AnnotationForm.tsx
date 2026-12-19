"use client";

import { memo, useState } from "react";
import { Check, TriangleAlert, Undo2 } from "lucide-react";
import {
  formatCategoryLabel,
  formatSpeciesLabel,
  type AnnotationTemplate,
  type DynamicChoices,
  type QualityItem,
  type SpeciesItem,
} from "@/lib/annotation-data";
import { QualityControl } from "./QualityControl";
import type { AnnotationDraft, SessionAnnotation, SyncStatus } from "./types";

const ZoneSelect = memo(function ZoneSelect({
  zone,
  onZoneChange,
}: Pick<AnnotationFormProps, "zone" | "onZoneChange">) {
  const [open, setOpen] = useState(false);
  const options = open ? ["UTC", ...Intl.supportedValuesOf("timeZone")] : [zone];
  return (
    <label>
      Camera timezone
      <select
        value={zone}
        onFocus={() => setOpen(true)}
        onPointerDown={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => onZoneChange(event.currentTarget.value)}
      >
        {options.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
});

interface AnnotationFormProps {
  recent: string[];
  skipReviewed: boolean;
  onSkipChange: (skip: boolean) => void;
  choices: DynamicChoices;
  qualityOptions: readonly QualityItem[];
  filteredTemplates: readonly AnnotationTemplate[];
  targetSpecies: string;
  onTargetSpeciesChange: (speciesCode: string) => void;
  categories: string[];
  speciesChoices: SpeciesItem[];
  selectedTemplate: string;
  draft: AnnotationDraft;
  zone: string;
  onZoneChange: (zone: string) => void;
  timeHint: string;
  sequenceStartTime: string;
  sequenceEndTime: string;
  missingFields: string[];
  editingAnnotation: SessionAnnotation | null | undefined;
  canSubmitAnnotation: boolean;
  syncStatus: SyncStatus;
  syncMessage: string;
  isOnline: boolean;
  onTemplateChange: (label: string) => void;
  onUpdateDraft: (patch: Partial<AnnotationDraft>) => void;
  onCategoryChange: (category: string) => void;
  onSequenceStartTimeChange: (value: string) => void;
  onSequenceEndTimeChange: (value: string) => void;
  onSaveFieldDefaults: () => void;
  onResetFieldDefaults: () => void;
  onSaveAnnotation: () => void;
  onCancelEditAnnotation: () => void;
  onResetForm: () => void;
}

export function AnnotationForm({
  recent,
  skipReviewed,
  onSkipChange,
  choices,
  qualityOptions,
  filteredTemplates,
  targetSpecies,
  onTargetSpeciesChange,
  categories,
  speciesChoices,
  selectedTemplate,
  draft,
  zone,
  onZoneChange,
  timeHint,
  sequenceStartTime,
  sequenceEndTime,
  missingFields,
  editingAnnotation,
  canSubmitAnnotation,
  syncStatus,
  syncMessage,
  isOnline,
  onTemplateChange,
  onUpdateDraft,
  onCategoryChange,
  onSequenceStartTimeChange,
  onSequenceEndTimeChange,
  onSaveFieldDefaults,
  onResetFieldDefaults,
  onSaveAnnotation,
  onCancelEditAnnotation,
  onResetForm,
}: AnnotationFormProps) {
  const [expanded, setExpanded] = useState(
    () => !draft.cameraUnit || !draft.cameraLocation || !draft.reviewerName || !draft.retrievalDate,
  );

  return (
    <aside className="annotation-panel" aria-label="Annotation details">
      <div className="panel-header">
        <div>
          <span className="eyebrow">Annotation</span>
          <h2>Details</h2>
        </div>
        <button
          className="button button-secondary"
          style={{ minHeight: "32px", height: "32px", fontSize: "0.82rem" }}
          type="button"
          onClick={onResetForm}
          title="Reset active form inputs"
        >
          Reset Form
        </button>
      </div>

      <details className="session-fields" open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>
          Session ·{" "}
          {[draft.cameraUnit, draft.cameraLocation, draft.retrievalDate, draft.reviewerName]
            .filter(Boolean)
            .join(" · ")}
        </summary>
        <div className="form-grid">
          <div className="inline-fields">
            <label>
              Camera Location
              <select
                value={draft.cameraLocation}
                onChange={(event) => onUpdateDraft({ cameraLocation: event.currentTarget.value })}
              >
                <option value="">Select</option>
                {choices.locations.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Camera Unit
              <select
                value={draft.cameraUnit}
                onChange={(event) => onUpdateDraft({ cameraUnit: event.currentTarget.value })}
              >
                <option value="">Select</option>
                {choices.cameras.map((camera) => (
                  <option key={camera.name} value={camera.name}>
                    {camera.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label>
            Retrieval date
            <input
              type="date"
              value={draft.retrievalDate}
              onChange={(event) => onUpdateDraft({ retrievalDate: event.currentTarget.value })}
            />
          </label>

          <ZoneSelect zone={zone} onZoneChange={onZoneChange} />
          <label>
            Reviewer
            <input
              list="reviewer-options"
              value={draft.reviewerName}
              onChange={(event) => onUpdateDraft({ reviewerName: event.currentTarget.value })}
              placeholder="Name"
            />
            <datalist id="reviewer-options">
              {choices.teamMembers.map((member) => (
                <option key={member.name} value={member.name} />
              ))}
            </datalist>
          </label>
          <div className="defaults-actions" role="group" aria-label="Field defaults">
            <button
              type="button"
              className="button viewer-control-btn"
              onClick={onSaveFieldDefaults}
              title="Save current Age, Banded, and Quality as defaults for this browser"
            >
              Save current defaults
            </button>
            <button
              type="button"
              className="button viewer-control-btn"
              onClick={onResetFieldDefaults}
            >
              Reset defaults
            </button>
          </div>
        </div>
      </details>

      <div className="form-grid">
        <div className="target-species-row">
          <label>
            Target species
            <select
              aria-label="Target species"
              disabled={!!editingAnnotation}
              value={targetSpecies}
              onChange={(event) => onTargetSpeciesChange(event.currentTarget.value)}
            >
              <option value="">All species</option>
              {choices.species.map((species) => (
                <option key={species.species_code} value={species.species_code}>
                  {formatSpeciesLabel(species)}
                </option>
              ))}
            </select>
          </label>
          {targetSpecies && (
            <button
              type="button"
              className="button viewer-control-btn"
              onClick={() => onTargetSpeciesChange("")}
              title="Show all species and templates"
            >
              All
            </button>
          )}
        </div>

        <QualityControl options={qualityOptions} value={draft.quality} onChange={quality => onUpdateDraft({ quality })} />

        {recent.length > 0 && (
          <div className="recent-templates" role="group" aria-label="Recent templates">
            {recent.map((label) => (
              <button
                type="button"
                className="filter-pill"
                key={label}
                title={label}
                onClick={() => onTemplateChange(label)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <label>
          Template
          <select value={selectedTemplate} onChange={(event) => onTemplateChange(event.currentTarget.value)}>
            <option value="">No template</option>
            {filteredTemplates.map((template) => (
              <option key={template.label} value={template.label}>
                {template.label}
              </option>
            ))}
          </select>
        </label>
        {targetSpecies && filteredTemplates.length === 0 && (
          <small className="template-empty-hint" role="status">
            No templates for {targetSpecies}.
          </small>
        )}

        {!targetSpecies && <fieldset className="segmented-control">
          <legend>Category</legend>
          {categories.map((category) => (
            <button
              key={category}
              className={draft.category === category ? "selected" : ""}
              type="button"
              onClick={() => onCategoryChange(category)}
            >
              {formatCategoryLabel(category)}
            </button>
          ))}
        </fieldset>}

        {!targetSpecies && <label>
          Species
          <select disabled={draft.category === "empty"} value={draft.species} onChange={(event) => onUpdateDraft({ species: event.currentTarget.value })}>
            <option value="">Select</option>
            {draft.category === "empty" && !speciesChoices.length && <option value={draft.species}>Empty</option>}
            {speciesChoices.map((species) => (
              <option key={species.species_code} value={species.species_code}>
                {formatSpeciesLabel(species)}
              </option>
            ))}
          </select>
        </label>}

        <div className="inline-fields">
          <label>
            Age
            <select value={draft.age} onChange={(event) => onUpdateDraft({ age: event.currentTarget.value })}>
              <option value="">Select</option>
              {choices.ages.map((age) => (
                <option key={age.code} value={age.code}>
                  {age.code} — {age.age.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label>
            Banded
            <select value={draft.banded} onChange={(event) => onUpdateDraft({ banded: event.currentTarget.value })}>
              <option value="">Select</option>
              {choices.banded.map((item) => (
                <option key={item.banded} value={item.banded}>
                  {item.notes ? `${item.banded} (${item.notes})` : item.banded}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          Behavior
          <select value={draft.behavior} onChange={(event) => onUpdateDraft({ behavior: event.currentTarget.value })}>
            <option value="">Select</option>
            {choices.behaviors.map((behavior) => (
              <option key={behavior.name} value={behavior.name}>
                {behavior.name}
              </option>
            ))}
          </select>
        </label>

        <div className="inline-fields">
          <label>
            Start time
            <input
              value={sequenceStartTime}
              onChange={(event) => onSequenceStartTimeChange(event.currentTarget.value)}
            />
          </label>
          <label>
            End time
            <input value={sequenceEndTime} onChange={(event) => onSequenceEndTimeChange(event.currentTarget.value)} />
          </label>
        </div>

        {timeHint && <small role="status">{timeHint}</small>}
        <label>
          Notes
          <textarea
            rows={4}
            value={draft.notes}
            onChange={(event) => onUpdateDraft({ notes: event.currentTarget.value })}
          />
        </label>
      </div>

      {missingFields.length ? (
        <div className="form-alert">
          <TriangleAlert size={20} aria-hidden="true" />
          <span>{missingFields.join(", ")}</span>
        </div>
      ) : null}

      <div className="save-bar">
        <label>
          <input type="checkbox" checked={skipReviewed} onChange={(event) => onSkipChange(event.target.checked)} /> Save
          and next unreviewed
        </label>
        <button
          title="Ctrl/⌘ + Enter"
          className="button button-save"
          type="button"
          onClick={onSaveAnnotation}
          disabled={!canSubmitAnnotation}
        >
          <Check size={20} aria-hidden="true" />
          {editingAnnotation ? "Update annotation" : "Save annotation"}
        </button>
      </div>
      {editingAnnotation ? (
        <button className="button button-secondary button-cancel-edit" type="button" onClick={onCancelEditAnnotation}>
          <Undo2 size={20} aria-hidden="true" />
          Cancel edit
        </button>
      ) : null}

      <div className={`sync-note ${syncStatus}`} aria-live="polite">
        {syncMessage ||
          (isOnline
            ? "Auto-sync on — saves locally and syncs to Supabase."
            : "Offline — saves locally and syncs automatically when back online.")}
      </div>
    </aside>
  );
}
