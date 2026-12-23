"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { QualityControl } from "./QualityControl";
import type { QualityItem } from "@/lib/annotation-data";
import { readSequenceTimes } from "@/lib/capture-time";
import { groupUnreviewedEmptySequences, type EmptySequence, type ReviewFrame } from "@/lib/review";
import { compactFileName, type LocalImage } from "./types";

const GAP_PRESETS = [1, 2, 5, 10] as const;
const MAX_PREVIEW_ROWS = 50;

interface BulkEmptyDialogProps {
  open: boolean;
  images: readonly LocalImage[];
  reviewedNames: ReadonlySet<string>;
  zone: string;
  qualityOptions: readonly QualityItem[];
  defaultQuality: string;
  saving: boolean;
  error: string;
  onConfirm: (sequences: EmptySequence[], options: { quality: string; notes: string; gapMinutes: number }) => void;
  onClose: () => void;
}

export function BulkEmptyDialog({
  open,
  images,
  reviewedNames,
  zone,
  qualityOptions,
  defaultQuality,
  saving,
  error,
  onConfirm,
  onClose,
}: BulkEmptyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [gapMinutes, setGapMinutes] = useState(2);
  const [quality, setQuality] = useState(defaultQuality);
  const [notes, setNotes] = useState("");
  const isNas = images[0]?.source === "synology";
  const [readExif, setReadExif] = useState(!isNas);
  const [processed, setProcessed] = useState(0);
  const [metadata, setMetadata] = useState<{ frames: ReviewFrame[]; fallbackCount: number } | null>(null);

  useEffect(() => {
    setMetadata(null);
    setProcessed(0);
    if (!open || !readExif) return;
    const controller = new AbortController();
    void readSequenceTimes(images, zone, controller.signal, setProcessed).then(result => {
      if (!controller.signal.aborted) setMetadata(result);
    });
    return () => controller.abort();
  }, [images, open, readExif, zone]);

  useEffect(() => {
    if (open) {
      setQuality(defaultQuality);
    }
  }, [defaultQuality, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          try {
            dialog.showModal();
          } catch {
            dialog.setAttribute("open", "");
          }
        } else {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open || dialog.hasAttribute("open")) {
      if (typeof dialog.close === "function") {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute("open");
        }
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [open]);

  const sequences = useMemo(() => {
    if (!open || (readExif && !metadata)) return [];
    return groupUnreviewedEmptySequences(metadata?.frames ?? images, reviewedNames, gapMinutes, zone);
  }, [gapMinutes, images, metadata, open, readExif, reviewedNames, zone]);

  const totalFrames = useMemo(
    () => sequences.reduce((sum, seq) => sum + seq.count, 0),
    [sequences],
  );

  if (!open) {
    return null;
  }

  const previewRows = sequences.slice(0, MAX_PREVIEW_ROWS);
  const remainingCount = sequences.length - previewRows.length;

  return (
    <dialog
      ref={dialogRef}
      className="bulk-empty-dialog"
      aria-labelledby="bulk-empty-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="help-dialog-header">
        <div>
          <span className="eyebrow">Bulk Action</span>
          <h2 id="bulk-empty-dialog-title">Bulk-tag unreviewed photos as Empty</h2>
        </div>
        <button className="icon-button" type="button" disabled={saving} onClick={onClose} aria-label="Close bulk tag dialog">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="help-dialog-body">
        <label className="bulk-empty-checkbox">
          <input type="checkbox" checked={readExif} disabled={saving}
            onChange={event => setReadExif(event.currentTarget.checked)} /> Use camera timestamps (EXIF)
        </label>
        <p role="status">
          {!readExif
            ? "Using file modification times. Enable EXIF if copying changed them." + (isNas ? " Reading EXIF downloads each NAS image." : "")
            : metadata
              ? `Read camera timestamps. ${metadata.fallbackCount} frames use file times or have no timestamp.`
              : `Reading timestamps… ${processed} of ${images.length}`}
        </p>
        <fieldset disabled={saving} className="form-grid">
          <label>
            Time-gap threshold (minutes)
            <input
              type="number"
              min={0}
              step={0.5}
              value={gapMinutes}
              onChange={(event) => {
                const value = Number(event.currentTarget.value);
                setGapMinutes(Number.isFinite(value) && value >= 0 ? value : 0);
              }}
            />
          </label>
          <div className="filter-pills" role="group" aria-label="Gap threshold presets">
            {GAP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`filter-pill${gapMinutes === preset ? " active" : ""}`}
                aria-pressed={gapMinutes === preset}
                onClick={() => setGapMinutes(preset)}
              >
                {preset} min
              </button>
            ))}
          </div>
          <div className="inline-fields">
            <QualityControl options={qualityOptions} value={quality} onChange={setQuality} />
            <label>
              Notes (optional)
              <input
                type="text"
                value={notes}
                placeholder="Optional note for these empty sequences"
                onChange={(event) => setNotes(event.currentTarget.value)}
              />
            </label>
          </div>
        </fieldset>

        {(!readExif || metadata) && <p className="bulk-empty-summary" role="status" aria-live="polite">
          <strong>
            {totalFrames.toLocaleString()} unreviewed {totalFrames === 1 ? "frame" : "frames"}
          </strong>{" "}
          will be grouped into{" "}
          <strong>
            {sequences.length.toLocaleString()} Empty {sequences.length === 1 ? "sequence" : "sequences"}
          </strong>{" "}
          (gaps over {gapMinutes} min, clock resets, missing times and reviewed frames split sequences).
        </p>}

        {sequences.length > 0 && (
          <div className="table-wrap bulk-empty-preview">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Frames</th>
                  <th>Count</th>
                  <th>Start time</th>
                  <th>End time</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((seq, index) => (
                  <tr key={`${seq.startIndex}-${seq.endIndex}`}>
                    <td>{index + 1}</td>
                    <td className="ident">
                      {seq.isSingleImage
                        ? compactFileName(seq.startFilename, 28)
                        : `${compactFileName(seq.startFilename, 22)} – ${compactFileName(seq.endFilename, 22)}`}
                    </td>
                    <td>{seq.count}</td>
                    <td>{seq.startTime || "—"}</td>
                    <td>{seq.endTime || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {remainingCount > 0 && (
          <p className="bulk-empty-more">…and {remainingCount.toLocaleString()} more sequences.</p>
        )}
      </div>

      <div className="help-dialog-footer bulk-empty-footer">
        {error && <span className="inline-error bulk-empty-error" role="alert">{error}</span>}
        <button className="button" type="button" autoFocus disabled={saving} onClick={onClose}>
          Cancel
        </button>
        <button
          className="button button-primary"
          type="button"
          disabled={saving || sequences.length === 0}
          onClick={() => onConfirm(sequences, { quality, notes, gapMinutes })}
        >
          {saving ? "Checking reviews…" : `Tag ${sequences.length} ${sequences.length === 1 ? "sequence" : "sequences"} (${totalFrames} ${totalFrames === 1 ? "frame" : "frames"})`}
        </button>
      </div>
    </dialog>
  );
}
