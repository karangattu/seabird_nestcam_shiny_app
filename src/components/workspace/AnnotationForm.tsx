"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Check, TriangleAlert, Undo2 } from "lucide-react";
import {
  formatCategoryLabel,
  formatQualityLabel,
  formatSpeciesLabel,
  type AnnotationTemplate,
  type DynamicChoices,
  type QualityItem,
  type SpeciesItem,
} from "@/lib/annotation-data";
import { timeWarning } from "@/lib/capture-time";
import { usePulse } from "@/lib/use-pulse";
import { SidebarSection, SidebarSettings, useSidebarLayout, type Section } from "./SidebarSettings";
import { TemplatePicker } from "./TemplatePicker";
import { QualityControl } from "./QualityControl";
import type { AnnotationDraft, SessionAnnotation, SyncStatus } from "./types";

const ZoneSelect = memo(function ZoneSelect({
  zone,
  onZoneChange,
}: Pick<AnnotationFormProps, "zone" | "onZoneChange">) {
  const [open, setOpen] = useState(false);
  const options = open
    ? Array.from(
        new Set([
          "UTC",
          zone,
          ...(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []),
        ]),
      )
    : [zone];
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
  saveCount: number;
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
  saveCount,
  onSaveAnnotation,
  onCancelEditAnnotation,
  onResetForm,
}: AnnotationFormProps) {
  const needsSession = [draft.cameraUnit, draft.cameraLocation, draft.reviewerName, draft.retrievalDate].some(
    (value) => !value.trim(),
  );
  const sidebar = useSidebarLayout(needsSession);
  const { layout, open, setOpen } = sidebar;
  const warning = timeWarning(sequenceStartTime, sequenceEndTime);
  const panel = useRef<HTMLElement>(null);
  const nudgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [templateApplyCount, setTemplateApplyCount] = useState(0);
  const [defaultsSavedCount, setDefaultsSavedCount] = useState(0);
  const templateApplied = usePulse(templateApplyCount, 420);
  const defaultsSaved = usePulse(defaultsSavedCount, 850);
  const showSaved = usePulse(saveCount, 1000);
  const missingFieldSet = useMemo(() => new Set(missingFields), [missingFields]);

  useEffect(() => () => {
    if (nudgeTimerRef.current !== null) clearTimeout(nudgeTimerRef.current);
  }, []);

  useEffect(() => {
    if (warning) setOpen((state) => ({ ...state, timestamps: true }));
  }, [warning, setOpen]);

  useEffect(() => {
    if (editingAnnotation) setOpen((state) => ({ ...state, observation: true }));
  }, [editingAnnotation?.id, setOpen]);

  function sectionProps(section: Section) {
    return {
      section,
      open: open[section],
      onToggle: () => setOpen((state) => ({ ...state, [section]: !state[section] })),
    };
  }

  function handleTemplateSelect(label: string) {
    onTemplateChange(label);
    if (label) setTemplateApplyCount((count) => count + 1);
  }

  function revealMissing() {
    const section = needsSession ? "session" : "observation";
    setOpen((state) => ({ ...state, [section]: true }));
    requestAnimationFrame(() => {
      const target = panel.current?.querySelector<HTMLElement>(`.sidebar-${section} [aria-invalid="true"]:enabled`);
      if (!target) return;
      target.focus();
      target.classList.remove("field-nudge");
      void target.offsetWidth;
      target.classList.add("field-nudge");
      if (nudgeTimerRef.current !== null) clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = setTimeout(() => {
        target.classList.remove("field-nudge");
        nudgeTimerRef.current = null;
      }, 650);
    });
  }

  const sessionSummary = [draft.cameraUnit, draft.cameraLocation, draft.retrievalDate, draft.reviewerName]
    .filter(Boolean)
    .join(" · ");
  const observationSummary = [
    !targetSpecies && draft.species,
    draft.age,
    draft.behavior && formatCategoryLabel(draft.behavior),
    draft.banded === "no" ? "Unbanded" : draft.banded === "yes" ? "Banded" : draft.banded,
  ]
    .filter(Boolean)
    .join(" · ");
  const timeSummary = [sequenceStartTime, sequenceEndTime]
    .filter(Boolean)
    .map((time) => time.split(" ").at(-1))
    .join(" – ");

  return (
    <aside className="annotation-panel" aria-label="Annotation details" ref={panel}>
      <div className="panel-header">
        <h2>{editingAnnotation ? "Edit annotation" : "Annotation"}</h2>
        <button className="button sidebar-reset" type="button" onClick={onResetForm} title="Reset active form inputs">
          Reset Form
        </button>
        <SidebarSettings {...sidebar} />
      </div>

      <SidebarSection
        {...sectionProps("session")}
        summary={[draft.cameraUnit, draft.reviewerName].filter(Boolean).join(" · ")}
        title={sessionSummary}
      >
        <div className="inline-fields">
          <label>
            Camera Location
            <select
              className="ident"
              aria-invalid={missingFieldSet.has("Camera Location")}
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
              className="ident"
              aria-invalid={missingFieldSet.has("Camera Unit")}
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
            aria-invalid={missingFieldSet.has("Retrieval Date")}
            value={draft.retrievalDate}
            onChange={(event) => onUpdateDraft({ retrievalDate: event.currentTarget.value })}
          />
        </label>

        <ZoneSelect zone={zone} onZoneChange={onZoneChange} />
        <label>
          Reviewer
          <input
            list="reviewer-options"
            aria-invalid={missingFieldSet.has("Reviewer Name")}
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
            className={`button viewer-control-btn${defaultsSaved ? " action-confirmed" : ""}`}
            onClick={() => {
              onSaveFieldDefaults();
              setDefaultsSavedCount((count) => count + 1);
            }}
            title="Save current Age, Banded, and Quality as defaults for this browser"
          >
            {defaultsSaved && <Check size={14} className="action-check" aria-hidden="true" />}
            {defaultsSaved ? "Defaults saved" : "Save current defaults"}
          </button>
          <button type="button" className="button viewer-control-btn" onClick={onResetFieldDefaults}>
            Reset defaults
          </button>
        </div>
      </SidebarSection>

      <div className="form-grid sidebar-main">
        {layout.target ? (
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
                  <option key={species.species_code} value={species.species_code} title={formatSpeciesLabel(species)}>
                    {species.species_code} — {formatCategoryLabel(species.common_name)}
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
        ) : (
          targetSpecies && (
            <button className="section-toggle" type="button" onClick={() => sidebar.configure({ target: true })}>
              Target species <span>{targetSpecies}</span>
            </button>
          )
        )}

        {layout.quality ? (
          <QualityControl
            options={qualityOptions}
            value={draft.quality}
            onChange={(quality) => onUpdateDraft({ quality })}
          />
        ) : (
          draft.quality && (
            <button className="section-toggle" type="button" onClick={() => sidebar.configure({ quality: true })}>
              Data quality <span>{formatQualityLabel(draft.quality)}</span>
            </button>
          )
        )}
        <TemplatePicker
          templates={filteredTemplates}
          targetSpecies={targetSpecies}
          selected={selectedTemplate}
          recent={recent}
          shortNames={layout.shortNames}
          showPinned={layout.pinned}
          showRecent={layout.recent}
          onSelect={handleTemplateSelect}
        />
      </div>
      <div className="sidebar-sections">
        <SidebarSection
          {...sectionProps("observation")}
          summary={observationSummary}
          summaryClassName={templateApplied ? "field-applied" : undefined}
        >
          {!targetSpecies && (
            <fieldset className="segmented-control">
              <legend>Category</legend>
              {categories.map((category) => (
                <button
                  key={category}
                  className={draft.category === category ? "selected" : ""}
                  aria-pressed={draft.category === category}
                  type="button"
                  onClick={() => onCategoryChange(category)}
                >
                  {formatCategoryLabel(category)}
                </button>
              ))}
            </fieldset>
          )}

          {!targetSpecies && (
            <label>
              Species
              <select
                className={templateApplied ? "field-applied" : undefined}
                disabled={draft.category === "empty"}
                aria-invalid={missingFieldSet.has("Species")}
                value={draft.species}
                onChange={(event) => onUpdateDraft({ species: event.currentTarget.value })}
              >
                <option value="">Select</option>
                {draft.category === "empty" && !speciesChoices.length && (
                  <option aria-invalid={missingFieldSet.has("Species")} value={draft.species}>
                    Empty
                  </option>
                )}
                {speciesChoices.map((species) => (
                  <option key={species.species_code} value={species.species_code} title={formatSpeciesLabel(species)}>
                    {species.species_code} — {formatCategoryLabel(species.common_name)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="inline-fields">
            <label>
              Age
              <select
                className={templateApplied ? "field-applied" : undefined}
                value={draft.age}
                onChange={(event) => onUpdateDraft({ age: event.currentTarget.value })}
              >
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
              <select
                className={templateApplied ? "field-applied" : undefined}
                value={draft.banded}
                onChange={(event) => onUpdateDraft({ banded: event.currentTarget.value })}
              >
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
            <select
              className={templateApplied ? "field-applied" : undefined}
              aria-invalid={missingFieldSet.has("Behavior")}
              value={draft.behavior}
              onChange={(event) => onUpdateDraft({ behavior: event.currentTarget.value })}
            >
              <option value="">Select</option>
              {choices.behaviors.map((behavior) => (
                <option key={behavior.name} value={behavior.name}>
                  {behavior.name}
                </option>
              ))}
            </select>
          </label>
        </SidebarSection>

        <SidebarSection {...sectionProps("timestamps")} summary={warning || timeSummary || "Automatic"}>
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
        </SidebarSection>
        <SidebarSection {...sectionProps("notes")} summary={draft.notes.trim() || "Optional"}>
          <textarea
            aria-label="Notes"
            rows={4}
            value={draft.notes}
            onChange={(event) => onUpdateDraft({ notes: event.currentTarget.value })}
          />
        </SidebarSection>
      </div>

      {missingFields.length ? (
        <button className="form-alert sidebar-missing" type="button" onClick={revealMissing}>
          <TriangleAlert size={15} aria-hidden="true" />
          <span>Missing {missingFields.join(", ")}</span>
        </button>
      ) : null}

      <div className="save-bar">
        <label>
          <input type="checkbox" checked={skipReviewed} onChange={(event) => onSkipChange(event.target.checked)} /> Save
          and next unreviewed
        </label>
        <div className={`save-button-wrap${showSaved ? " is-saved" : ""}`}>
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
          {showSaved && (
            <span key={saveCount} className="save-flash" aria-hidden="true">
              <Check size={20} />
              Saved
            </span>
          )}
        </div>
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
