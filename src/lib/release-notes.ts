export type ReleaseNote = {
  version: string;
  date: string;
  highlights: { title: string; body: string }[];
};

// Newest first. The What's New dialog shows the first entry once per version,
// so add an entry here in the same change that bumps the version in package.json.
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "0.5.9",
    date: "2026-12-31",
    highlights: [
      {
        title: "Refreshed workspace design",
        body: "Redesigned the empty workspace with a Start a review header, hid the empty viewer before images load, and refreshed the color palette, spacing, and panels across the workspace, viewer, and dashboard.",
      },
      {
        title: "Clearer primary actions",
        body: "Load NAS images is now the primary action in the source panel, and the dashboard add-form buttons use a calmer secondary style so the main actions stand out.",
      },
    ],
  },
  {
    version: "0.5.8",
    date: "2026-12-23",
    highlights: [
      {
        title: "Consistent dark mode and visual polish",
        body: "Aligned dark-mode palettes across the offline page, desktop settings and status screens, and user guide, matched pop-out viewer mark button colors to the main viewer, and refined keyboard focus indicators, error colors, and table layouts.",
      },
      {
        title: "Viewer, offline, and dashboard reliability fixes",
        body: "Preserved loaded review status when going offline, prevented non-image drops from clearing active images, isolated viewer shortcuts while modal dialogs are open, fixed desktop manual update error alerts, and improved dashboard modal accessibility and keyboard editing.",
      },
    ],
  },
  {
    version: "0.5.7",
    date: "2026-12-22",
    highlights: [
      {
        title: "Clearer review and form feedback",
        body: "Added subtle confirmation states for applying templates, pinning favorites, saving field defaults, exporting CSVs, jumping to the next unreviewed frame, and locating missing required fields.",
      },
      {
        title: "Smoother workspace controls",
        body: "Refined progress coverage updates, collapsible sidebar sections, row removals, sync count updates, image adjustments, and button zoom interactions while honoring reduced-motion preferences.",
      },
    ],
  },
  {
    version: "0.5.6",
    date: "2026-12-22",
    highlights: [
      {
        title: "Checkmark direction fix",
        body: "Corrected the save and sync confirmation checkmarks to draw from left to right.",
      },
    ],
  },
  {
    version: "0.5.5",
    date: "2026-12-21",
    highlights: [
      {
        title: "Refined batch completion indicator",
        body: "Updated the viewer's batch-complete indicator to depict an illustrated Hawaiian Petrel.",
      },
      {
        title: "Updated release notes",
        body: "Revised recent release notes to focus concisely on functional improvements.",
      },
    ],
  },
  {
    version: "0.5.4",
    date: "2026-12-21",
    highlights: [
      {
        title: "Save confirmation clarity",
        body: "Resolved a label overlap on the save confirmation state and aligned it cleanly to the button.",
      },
      {
        title: "Dark-mode contrast",
        body: "Corrected viewer indicator contrast so colors stay consistent across light and dark themes.",
      },
    ],
  },
  {
    version: "0.5.3",
    date: "2026-12-21",
    highlights: [
      {
        title: "Clearer save and sync feedback",
        body: "Added immediate confirmation when saving annotations, highlighting updated rows, and confirming completed uploads.",
      },
      {
        title: "Theme-aware color palette",
        body: "Derived badge, tint, and alert colors from the active theme palette to maintain legibility in both light and dark modes.",
      },
      {
        title: "Reduced-motion support",
        body: "Visual transitions honor the system reduced-motion preference.",
      },
    ],
  },
  {
    version: "0.5.2",
    date: "2026-12-19",
    highlights: [
      {
        title: "Improved typography and legibility",
        body: "Bundled the Inter font with adjusted weights, minimum sizes, and line spacing for consistent rendering across devices during long review sessions.",
      },
      {
        title: "Clearer camera IDs and file names",
        body: "Enabled slashed zeros and tailed lowercase L characters so visually similar glyphs (0/O and l/I/1) are easier to distinguish.",
      },
      {
        title: "Version release notes dialog",
        body: "Displays release highlights once per version on launch and remains accessible from the Help guide.",
      },
      {
        title: "Management list layout fix",
        body: "Constrained camera unit, location, and team tables within their cards to prevent horizontal overflow.",
      },
    ],
  },
  {
    version: "0.5.1",
    date: "2026-12-18",
    highlights: [
      {
        title: "No-activity selections saved as Empty",
        body: "Selecting No activity on a single frame or marked range now saves one Empty annotation preserving timestamps, data quality, and notes.",
      },
      {
        title: "Table, export, and undo support",
        body: "Empty annotations appear in Saved annotations and CSV exports, and can be removed with Undo no activity.",
      },
      {
        title: "Backward compatibility",
        body: "Previously saved no-activity decisions remain valid for coverage calculations and undo operations.",
      },
    ],
  },
];

export const LATEST_RELEASE_NOTE: ReleaseNote | undefined = RELEASE_NOTES[0];
