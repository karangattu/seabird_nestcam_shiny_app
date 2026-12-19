export type ReleaseNote = {
  version: string;
  date: string;
  highlights: { title: string; body: string }[];
};

// Newest first. The What's New dialog shows the first entry once per version,
// so add an entry here in the same change that bumps the version in package.json.
export const RELEASE_NOTES: ReleaseNote[] = [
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
