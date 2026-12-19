"use client";

import { Cloud, HelpCircle, Keyboard, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { openWhatsNew } from "@/components/WhatsNewDialog";

interface HelpDialogProps {
  open: boolean;
  onClose: () => void;
}

const KEYBOARD_SHORTCUTS = [
  { keys: ["←", "→"], label: "Previous / Next image" },
  { keys: ["S"], label: "Mark or clear Start image" },
  { keys: ["E"], label: "Mark or clear End image" },
  { keys: ["I"], label: "Toggle Single image" },
  { keys: ["Space"], label: "Play / Pause sequence preview" },
  { keys: ["Ctrl/Cmd + Enter"], label: "Save a complete annotation and advance" },
  { keys: ["Ctrl/Cmd + Scroll"], label: "Zoom image (drag to pan when zoomed)" },
  { keys: ["Double-click"], label: "Open fullscreen viewer" },
  { keys: ["0", "Esc"], label: "Reset zoom / Close fullscreen or dialog" },
  { keys: ["?"], label: "Open Help guide" },
];

export function HelpDialog({ open, onClose }: HelpDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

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

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      className="help-dialog"
      aria-labelledby="help-dialog-title"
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
        <div className="help-dialog-title-wrap">
          <HelpCircle size={22} aria-hidden="true" />
          <div>
            <span className="eyebrow">Guide</span>
            <h2 id="help-dialog-title">How Seabird NestCam Works</h2>
          </div>
        </div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close help" title="Close help">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="help-dialog-body">
        <section className="help-section">
          <h3>Quick Start</h3>
          <ol className="help-steps">
            <li>
              <span className="help-step-num">1</span>
              <div>
                <strong>Load images</strong> — Drop a local folder or files, or browse folders on the Synology NAS. The source panel collapses automatically once loaded; click <em>Change source</em> anytime to switch folders.
              </div>
            </li>
            <li>
              <span className="help-step-num">2</span>
              <div>
                <strong>Mark frames</strong> — Step with <code>←</code> / <code>→</code> or preview with <code>Space</code>. Press <code>S</code> to mark Start and <code>E</code> for End, or <code>I</code> for a Single image.
              </div>
            </li>
            <li>
              <span className="help-step-num">3</span>
              <div>
                <strong>Fill details &amp; Save</strong> — Pick a template for common observations. Select Bad Placement to record a camera issue. Clicking Save stores the row and jumps to the next frame.
              </div>
            </li>
            <li>
              <span className="help-step-num">4</span>
              <div>
                <strong>Auto-sync &amp; Review</strong> — Annotations sync to Supabase automatically in the background so teammates see <em>Reviewed</em> badges update live.
              </div>
            </li>
          </ol>
        </section>

        <section className="help-section">
          <h3>
            <Cloud size={18} aria-hidden="true" />
            <span>Auto-Sync &amp; Offline Mode</span>
          </h3>
          <div className="help-callout">
            <p>
              Every annotation saves to your browser immediately (zero wait time) and automatically syncs to Supabase. Row badges show <strong>Synced</strong>, <strong>Syncing…</strong>, <strong>Pending</strong>, or <strong>Failed</strong>.
            </p>
            <ul>
              <li>If you go offline or hit a temporary error, unsynced rows stay queued locally and retry automatically when your connection returns (or when you click <strong>Retry sync</strong> / <strong>Sync now</strong>).</li>
              <li><strong>Edit</strong>, <strong>Delete</strong>, or <strong>Undo last</strong> on a synced row updates or removes that record in Supabase too.</li>
              <li><strong>Reset Session</strong> clears only the local workspace view and unsynced drafts — already-synced annotations remain safely stored in Supabase.</li>
            </ul>
          </div>
        </section>

        <section className="help-section">
          <h3>
            <Keyboard size={18} aria-hidden="true" />
            <span>Keyboard Shortcuts</span>
          </h3>
          <div className="help-shortcut-grid">
            {KEYBOARD_SHORTCUTS.map((item) => (
              <div key={item.label} className="help-shortcut-item">
                <div className="help-shortcut-keys">
                  {item.keys.map((keyLabel) => (
                    <kbd key={keyLabel} className="help-kbd">
                      {keyLabel}
                    </kbd>
                  ))}
                </div>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="help-section">
          <h3>
            <SlidersHorizontal size={18} aria-hidden="true" />
            <span>Viewer, Filters &amp; Management</span>
          </h3>
          <ul className="help-tips-list">
            <li>Check <strong>Session</strong> before reviewing. Camera, location and retrieval date determine which filenames count as reviewed. The viewer shows EXIF time or file modification time in the selected timezone.</li>
            <li>Use <strong>Go</strong> with a frame number, filename or file date (YYYY-MM-DD). Use <strong>Resume latest</strong> to refresh saved annotations and jump to the frame after the highest-timestamped reviewed photo. Use <strong>Resume review</strong> to reopen a NAS session or reselect the original local files.</li>
            <li>Use <strong>Pop out</strong> in the viewer toolbar to detach the full-frame image into a resizable window for a second monitor. Select <strong>Fullscreen</strong> in that window to hide its controls, or <strong>Dock</strong> to bring it back.</li>
            <li>Pick a <strong>Target species</strong> at the top of the annotation panel to hide templates and species for other birds. <strong>Banded</strong> defaults to <em>no</em>. Customize defaults inside <strong>Session</strong>.</li>
            <li>Choose a template and click the star to pin it for that species. Click a pin to apply it. Use <strong>Sidebar settings</strong> beside <strong>Reset Form</strong> to customize sections, shortcuts and template names on this device.</li>
            <li>Open <strong>Observation</strong> to edit age, banded status and behavior. Click a missing-field message to jump to the first incomplete field.</li>
            <li><strong>Good Placement</strong> and <strong>Bad Placement</strong> set data quality for subsequent saves. Choose <strong>Bad Placement</strong> to see specific issues. Select an issue again to clear it, or switch to <strong>Good Placement</strong> when the camera is back in position.</li>
            <li>After tagging wildlife sequences, click <strong>Bulk tag empty</strong> to group all remaining unreviewed frames into Empty sequences using a configurable time gap (default 2 minutes). Check the preview before saving. Local files use EXIF when available. For NAS folders, enable EXIF if file times changed when copying photos.</li>
            <li>Choose <strong>Set inventory</strong> only for a complete retrieval. Use <strong>No activity</strong> to save the current frame or marked range as one Empty annotation. <strong>Undo no activity</strong> removes that entry. Flag a synced observation for a second opinion. Find coverage and requests under <strong>Manage App → Progress</strong>.</li>
            <li>
              Use <strong>Adjust</strong> (Brightness / Contrast) for dark IR night frames and the topbar <strong>Dark mode</strong> toggle for low-glare review.
            </li>
            <li>
              Filter the thumbnail strip by <strong>All</strong>, <strong>Unreviewed</strong>, or <strong>Marked</strong>, and click <strong>Next unreviewed</strong> to skip images already annotated by you or teammates.
            </li>
            <li>
              Open <strong>Manage App</strong> to edit shared cameras, locations, species, and templates, search or bulk-export/delete annotations, and inspect the <strong>Activity Log</strong>.
            </li>
          </ul>
        </section>
      </div>

      <div className="help-dialog-footer">
        <button
          className="button"
          type="button"
          onClick={() => {
            onClose();
            openWhatsNew();
          }}
        >
          What&rsquo;s new
        </button>
        <button className="button button-primary" type="button" onClick={onClose}>
          Got it
        </button>
      </div>
    </dialog>
  );
}
