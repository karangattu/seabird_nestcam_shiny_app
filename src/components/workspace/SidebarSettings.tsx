"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Settings2, X } from "lucide-react";
import { usePulse } from "@/lib/use-pulse";
import { readPreference } from "./session";
import { writeStoredJson } from "./types";

const LAYOUT_KEY = "nest-sidebar-layout-v1";
const sections = {
  session: "Session",
  observation: "Observation",
  timestamps: "Timestamps",
  notes: "Notes",
};
const options = {
  target: "Target species",
  quality: "Data quality",
  pinned: "Pinned templates",
  recent: "Recent templates",
  shortNames: "Short template names",
};

export type Section = keyof typeof sections;
type Layout = Record<Section | keyof typeof options, boolean>;
const compact: Layout = {
  session: false,
  observation: false,
  timestamps: false,
  notes: false,
  target: true,
  quality: true,
  pinned: true,
  recent: false,
  shortNames: true,
};
const expanded: Layout = {
  ...compact,
  session: true,
  observation: true,
  timestamps: true,
  notes: true,
  recent: true,
};

function readLayout() {
  const saved = readPreference<Partial<Layout>>(LAYOUT_KEY, {});
  const layout = { ...compact };
  for (const key of Object.keys(layout) as (keyof Layout)[]) {
    if (typeof saved[key] === "boolean") layout[key] = saved[key];
  }
  return layout;
}

export function useSidebarLayout(needsSetup: boolean) {
  const [layout, setLayout] = useState(readLayout);
  // Opening a section for a single observation doesn't change its saved default.
  const [open, setOpen] = useState(() => ({ ...layout, session: needsSetup || layout.session }));
  const [storageError, setStorageError] = useState(false);

  function configure(changes: Partial<Layout>) {
    const next = { ...layout, ...changes };
    setStorageError(!writeStoredJson(LAYOUT_KEY, next));
    setLayout(next);
    setOpen((current) => ({ ...current, ...changes }));
  }

  return { layout, open, setOpen, configure, storageError };
}

export function SidebarSettings({
  layout,
  configure,
  storageError,
}: Pick<ReturnType<typeof useSidebarLayout>, "layout" | "configure" | "storageError">) {
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();

  function close() {
    setVisible(false);
    toggle.current?.focus();
  }

  useEffect(() => {
    if (!visible) return;
    function dismiss(event: Event) {
      if (!root.current?.contains(event.target as Node)) setVisible(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [visible]);

  function matchesPreset(preset: Layout) {
    return (Object.keys(preset) as (keyof Layout)[]).every((key) => layout[key] === preset[key]);
  }

  function checkboxes(items: typeof sections | typeof options) {
    return Object.entries(items).map(([key, label]) => (
      <label key={key}>
        <input
          type="checkbox"
          checked={layout[key as keyof Layout]}
          onChange={(event) => configure({ [key]: event.currentTarget.checked })}
        />
        {label}
      </label>
    ));
  }

  return (
    <div
      className="sidebar-settings"
      ref={root}
      onKeyDown={(event) => {
        if (!visible) return;
        event.stopPropagation();
        if (event.key === "Escape") close();
      }}
    >
      <button
        type="button"
        className="icon-button"
        title="Sidebar settings"
        aria-label="Sidebar settings"
        ref={toggle}
        aria-expanded={visible}
        aria-controls={visible ? id : undefined}
        onClick={() => setVisible(!visible)}
      >
        <Settings2 size={18} aria-hidden="true" />
      </button>
      {visible && (
        <div className="sidebar-menu" id={id} role="group" aria-label="Sidebar settings">
          <div className="sidebar-menu-heading">
            <strong>Sidebar settings</strong>
            <button type="button" className="icon-button" aria-label="Close sidebar settings" onClick={close}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="inline-fields">
            <button
              type="button"
              className="button"
              aria-pressed={matchesPreset(compact)}
              onClick={() => configure(compact)}
            >
              Compact
            </button>
            <button
              type="button"
              className="button"
              aria-pressed={matchesPreset(expanded)}
              onClick={() => configure(expanded)}
            >
              Expanded
            </button>
          </div>
          <fieldset>
            <legend>Open by default</legend>
            {checkboxes(sections)}
          </fieldset>
          <fieldset>
            <legend>Show</legend>
            {checkboxes(options)}
          </fieldset>
          <small role="status">
            {storageError ? "Storage unavailable. Changes last until reload." : "Saved on this device."}
          </small>
        </div>
      )}
    </div>
  );
}

export function SidebarSection({
  section,
  summary,
  summaryClassName,
  title = summary,
  open,
  onToggle,
  children,
}: {
  section: Section;
  summary: string;
  summaryClassName?: string;
  title?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const opening = usePulse(open, 220);
  return (
    <div className={`sidebar-section sidebar-${section}`}>
      <button className="section-toggle" type="button" onClick={onToggle} aria-expanded={open} aria-controls={id}>
        <ChevronRight aria-hidden="true" size={15} />
        {sections[section]}
        {!open && <span className={summaryClassName} title={title}>{summary}</span>}
      </button>
      <div id={id} hidden={!open} className={`sidebar-section-body${opening ? " opening" : ""}`}>
        <div className="form-grid">{children}</div>
      </div>
    </div>
  );
}
