"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import type { DynamicChoices } from "@/lib/annotation-data";
import type { AnnotationFormState } from "./types";

interface AnnotationFormModalProps {
  isOpen: boolean;
  form: AnnotationFormState;
  choices: DynamicChoices;
  saving: boolean;
  onChange: React.Dispatch<React.SetStateAction<AnnotationFormState>>;
  onSubmit: (e: React.FormEvent) => Promise<void>;
  onClose: () => void;
}

export function AnnotationFormModal({
  isOpen,
  form,
  choices,
  saving,
  onChange,
  onSubmit,
  onClose,
}: AnnotationFormModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    modalRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const s of choices.species) {
      if (s.category) cats.add(s.category);
    }
    return Array.from(cats).sort();
  }, [choices.species]);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="annotation-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "680px", width: "95%" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
          <h3 id="annotation-modal-title" style={{ margin: 0 }}>{form.id ? "Edit Annotation" : "Add Annotation"}</h3>
          <button
            className="icon-button"
            onClick={onClose}
            type="button"
            aria-label="Close annotation form"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={onSubmit} className="form-grid">
          <div className="inline-fields">
            <label>
              Start Filename
              <input
                type="text"
                value={form.start_filename}
                onChange={(e) => onChange((f) => ({ ...f, start_filename: e.target.value }))}
                required
              />
            </label>
            <label>
              End Filename
              <input
                type="text"
                value={form.end_filename}
                onChange={(e) => onChange((f) => ({ ...f, end_filename: e.target.value }))}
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
                value={form.camera_location}
                onChange={(e) => onChange((f) => ({ ...f, camera_location: e.target.value }))}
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
                value={form.camera_unit}
                onChange={(e) => onChange((f) => ({ ...f, camera_unit: e.target.value }))}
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
                value={form.retrieval_date}
                onChange={(e) => onChange((f) => ({ ...f, retrieval_date: e.target.value }))}
                required
              />
            </label>
            <label>
              Category
              <input
                type="text"
                list="modal-category-list"
                value={form.category}
                onChange={(e) => onChange((f) => ({ ...f, category: e.target.value }))}
              />
              <datalist id="modal-category-list">
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </label>
          </div>
          <div className="inline-fields">
            <label>
              Species
              <input
                type="text"
                list="modal-species-list"
                value={form.species}
                onChange={(e) => onChange((f) => ({ ...f, species: e.target.value }))}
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
                value={form.behavior}
                onChange={(e) => onChange((f) => ({ ...f, behavior: e.target.value }))}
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
                value={form.age}
                onChange={(e) => onChange((f) => ({ ...f, age: e.target.value }))}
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
                value={form.banded}
                onChange={(e) => onChange((f) => ({ ...f, banded: e.target.value }))}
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
                value={form.quality}
                onChange={(e) => onChange((f) => ({ ...f, quality: e.target.value }))}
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
                value={form.reviewer_name}
                onChange={(e) => onChange((f) => ({ ...f, reviewer_name: e.target.value }))}
                required
              />
            </label>
          </div>
          <div className="inline-fields">
            <label>
              Sequence Start Time
              <input
                type="text"
                value={form.sequence_start_time}
                onChange={(e) => onChange((f) => ({ ...f, sequence_start_time: e.target.value }))}
              />
            </label>
            <label>
              Sequence End Time
              <input
                type="text"
                value={form.sequence_end_time}
                onChange={(e) => onChange((f) => ({ ...f, sequence_end_time: e.target.value }))}
              />
            </label>
          </div>
          <label className="modal-checkbox">
            <input
              type="checkbox"
              checked={form.is_single_image === "true"}
              onChange={(e) => onChange((f) => ({ ...f, is_single_image: e.target.checked ? "true" : "false" }))}
            />
            Single image observation
          </label>
          <label>
            Notes
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => onChange((f) => ({ ...f, notes: e.target.value }))}
            />
          </label>
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
            <button className="button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="button button-primary" type="submit" disabled={saving}>
              {saving ? "Saving..." : form.id ? "Save Changes" : "Create Annotation"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
