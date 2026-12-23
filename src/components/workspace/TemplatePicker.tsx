"use client";

import { Star } from "lucide-react";
import { useMemo, useState } from "react";
import { buildTemplateLabel, type AnnotationTemplate } from "@/lib/annotation-data";
import { usePulse } from "@/lib/use-pulse";
import { readPreference } from "./session";
import { writeStoredJson } from "./types";

const FAVORITES_KEY = "nest-template-favorites-v1";

function favoriteKey(template: AnnotationTemplate) {
  return JSON.stringify([template.species, template.id || template.label]);
}

function readFavorites() {
  const saved = readPreference<unknown>(FAVORITES_KEY, []);
  return new Set<string>(Array.isArray(saved) ? saved.filter((value) => typeof value === "string") : []);
}

export function shortTemplateName(template: AnnotationTemplate, targetSpecies: string) {
  // Keep team-written names and the exact age codes used by the project.
  if (template.label !== buildTemplateLabel(template)) return template.label;
  const { species, age, behavior, banded } = template;
  const action = behavior.charAt(0).toUpperCase() + behavior.slice(1).replaceAll("_", " ");
  const band = banded === "yes" ? "Banded" : banded === "no" ? "" : banded;
  return [targetSpecies === species ? "" : species, age, action, band].filter(Boolean).join(" · ") || template.label;
}

interface TemplatePickerProps {
  templates: readonly AnnotationTemplate[];
  targetSpecies: string;
  selected: string;
  recent: readonly string[];
  shortNames: boolean;
  showPinned: boolean;
  showRecent: boolean;
  onSelect: (label: string) => void;
}

export function TemplatePicker({
  templates,
  targetSpecies,
  selected,
  recent,
  shortNames,
  showPinned,
  showRecent,
  onSelect,
}: TemplatePickerProps) {
  const [favorites, setFavorites] = useState(readFavorites);
  const [storageError, setStorageError] = useState(false);
  const [pinPopCount, setPinPopCount] = useState(0);
  const poppingPin = usePulse(pinPopCount, 260);
  const { names, pinned, byLabel, pinnedSet } = useMemo(() => {
    const names = new Map<string, string>();
    const byLabel = new Map<string, AnnotationTemplate>();
    const pinned: string[] = [];
    const pinnedSet = new Set<string>();
    for (const template of templates) {
      byLabel.set(template.label, template);
      names.set(template.label, shortNames ? shortTemplateName(template, targetSpecies) : template.label);
      if (favorites.has(favoriteKey(template))) {
        pinned.push(template.label);
        pinnedSet.add(template.label);
      }
    }
    return { names, pinned, byLabel, pinnedSet };
  }, [templates, targetSpecies, shortNames, favorites]);
  const current = byLabel.get(selected);
  const isPinned = !!current && favorites.has(favoriteKey(current));
  const pinLabel = isPinned ? "Unpin template" : "Pin template";

  function togglePin() {
    if (!current) return;
    const key = favoriteKey(current);
    const next = new Set(favorites);
    if (isPinned) next.delete(key);
    else {
      next.add(key);
      setPinPopCount((count) => count + 1);
    }
    setFavorites(next);
    setStorageError(!writeStoredJson(FAVORITES_KEY, [...next]));
  }

  function shortcuts(title: string, labels: readonly string[]) {
    if (!labels.length) return null;
    return (
      <div className="template-shortcuts" role="group" aria-label={title}>
        <span>{title}</span>
        <div className="recent-templates">
          {labels.map((label) => (
            <button
              type="button"
              key={label}
              title={label}
              className={`filter-pill${label === selected ? " active" : ""}`}
              onClick={() => onSelect(label)}
            >
              {names.get(label)}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="template-picker">
        <label>
          Template
          <select
            value={current?.label ?? ""}
            title={current?.label}
            onChange={(event) => onSelect(event.currentTarget.value)}
          >
            <option value="">No template</option>
            {templates.map(({ label }) => (
              <option key={label} value={label} title={label}>
                {names.get(label)}
              </option>
            ))}
          </select>
        </label>
        {showPinned && (
          <button
            type="button"
            className={`icon-button pin-template${poppingPin ? " pin-pop" : ""}`}
            disabled={!current}
            aria-label={pinLabel}
            title={current ? pinLabel : "Select a template to pin it"}
            aria-pressed={isPinned}
            onClick={togglePin}
          >
            <Star size={17} aria-hidden="true" fill={isPinned ? "currentColor" : "none"} />
          </button>
        )}
      </div>
      {storageError && <small role="status">Storage unavailable. Pins last until reload.</small>}
      {targetSpecies && !templates.length && (
        <small className="template-empty-hint" role="status">
          No templates for {targetSpecies}.
        </small>
      )}
      {showPinned && shortcuts("Pinned templates", pinned)}
      {showRecent &&
        shortcuts(
          "Recent templates",
          recent.filter((label) => !showPinned || !pinnedSet.has(label)),
        )}
    </>
  );
}
