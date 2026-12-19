"use client";

import { Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { LATEST_RELEASE_NOTE, type ReleaseNote } from "@/lib/release-notes";

export const WHATS_NEW_STORAGE_KEY = "seabird-whats-new-seen";
const OPEN_EVENT = "seabird:open-whats-new";

/** Reopens the dialog on request, for example from the Help guide. */
export function openWhatsNew(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

function hasSeen(version: string): boolean {
  try {
    return window.localStorage.getItem(WHATS_NEW_STORAGE_KEY) === version;
  } catch {
    // Without storage we cannot remember a dismissal, so stay quiet instead of nagging every launch.
    return true;
  }
}

function markSeen(version: string): void {
  try {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, version);
  } catch {}
}

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

export function WhatsNewDialog({ note = LATEST_RELEASE_NOTE }: { note?: ReleaseNote }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const version = note?.version;

  useEffect(() => {
    if (!version) return;
    if (!hasSeen(version)) setOpen(true);
    const handleOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_EVENT, handleOpen);
  }, [version]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog || dialog.open) return;
    try {
      dialog.showModal();
    } catch {
      dialog.setAttribute("open", "");
    }
  }, [open]);

  const close = useCallback(() => {
    if (version) markSeen(version);
    setOpen(false);
  }, [version]);

  if (!open || !note) return null;

  return (
    <dialog
      ref={dialogRef}
      className="help-dialog whats-new-dialog"
      aria-labelledby="whats-new-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) close();
      }}
    >
      <div className="help-dialog-header">
        <div className="help-dialog-title-wrap">
          <Sparkles size={22} aria-hidden="true" />
          <div>
            <span className="eyebrow">
              Version {note.version} · <time dateTime={note.date}>{formatDate(note.date)}</time>
            </span>
            <h2 id="whats-new-title">What&rsquo;s new</h2>
          </div>
        </div>
        <button className="icon-button" type="button" onClick={close} aria-label="Close what's new" title="Close">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="help-dialog-body">
        <ul className="whats-new-list">
          {note.highlights.map((highlight) => (
            <li key={highlight.title}>
              <strong>{highlight.title}</strong>
              <p>{highlight.body}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="help-dialog-footer">
        <button className="button button-primary" type="button" onClick={close} autoFocus>
          Got it
        </button>
      </div>
    </dialog>
  );
}
