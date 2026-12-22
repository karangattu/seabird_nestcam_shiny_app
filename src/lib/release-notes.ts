export type ReleaseNote = {
  version: string;
  date: string;
  highlights: { title: string; body: string }[];
};

// Newest first. The What's New dialog shows the first entry once per version,
// so add an entry here in the same change that bumps the version in package.json.
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "0.5.4",
    date: "2026-12-21",
    highlights: [
      {
        title: "Cleaner save confirmation",
        body: "The \u201cSaved\u201d flash no longer overlaps \u201cSave annotation\u201d as it fades back out, and its position stays locked to the button.",
      },
      {
        title: "Natural seabird colors in dark mode",
        body: "The batch-complete seabird keeps its white body, dark wings and dark eye in dark mode instead of inverting.",
      },
    ],
  },
  {
    version: "0.5.3",
    date: "2026-12-21",
    highlights: [
      {
        title: "You can see each save land",
        body: "The save button flashes \u201cSaved\u201d once, the row you just saved highlights in the table, and the synced pill ticks when everything has uploaded.",
      },
      {
        title: "A small send-off for a finished batch",
        body: "Review the last unreviewed frame and a seabird glides across the viewer once, so you know the batch is done.",
      },
      {
        title: "Gentle motion, only when something happens",
        body: "Marked ranges sweep across the thumbnails, a newly reviewed badge pops, view and tab switches fade, and the active tab underline slides. Effects stay off if your system asks for reduced motion.",
      },
      {
        title: "Steadier colors in light and dark",
        body: "Badges, tints and alert text now come from the live palette, so they stay readable and match the theme instead of using fixed fills.",
      },
    ],
  },
  {
    version: "0.5.2",
    date: "2026-12-19",
    highlights: [
      {
        title: "Easier on the eyes",
        body: "Text is lighter, the smallest labels are larger and lines have more room, so long review sessions are less tiring. The app now carries its own font, so it looks the same on every computer.",
      },
      {
        title: "Clearer camera IDs and file names",
        body: "Zeros are slashed and the lowercase l has a tail, so 0 and O, and l, I and 1, are easy to tell apart.",
      },
      {
        title: "What\u2019s new, once per update",
        body: "This window appears the first time you open a new version. Open it again any time from the Help guide.",
      },
      {
        title: "Manage App lists stay in their cards",
        body: "The camera unit, location and team tables no longer spill over the forms beside them.",
      },
    ],
  },
  {
    version: "0.5.1",
    date: "2026-12-18",
    highlights: [
      {
        title: "No activity now saves an Empty annotation",
        body: "Select No activity on a single photo, or mark a start and end frame first, and the app saves one Empty annotation for the whole selection. It keeps the timestamps, data quality and notes.",
      },
      {
        title: "Empty frames show up where you expect them",
        body: "These entries appear in Saved annotations and in CSV exports. Undo no activity removes the most recent one for your reviewer and retrieval.",
      },
      {
        title: "Earlier no-activity decisions are safe",
        body: "Decisions saved before this version still count toward coverage and can still be undone. They stay in their original format.",
      },
    ],
  },
];

export const LATEST_RELEASE_NOTE: ReleaseNote | undefined = RELEASE_NOTES[0];
