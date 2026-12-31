<div align="center">

# Seabird NestCam Annotation

A desktop and web app for reviewing seabird nest camera images
and recording observations as a team.

</div>

---

Nest cameras produce thousands of frames. This app makes reviewing them faster and more consistent: reviewers mark the exact frames where something happens, add structured details, and every annotation is shared instantly — so images are not reviewed twice.

## Features

- **Resume a review** — Restore the last NAS folder or reselect local files. The app checks the file list before restoring the frame, marks, draft, and filters.
- **Review images** — Load local files or browse a Synology NAS. Step frame by frame, play sequences, zoom, adjust brightness and contrast, or open the fullscreen viewer.
- **Mark sequences** — Flag start and end frames, or a single image, by mouse or keyboard (`←` / `→`, `S`, `E`, `I`, `Space`).
- **Annotate consistently** — Species, age, banded status, behavior, quality flags, and notes, with reusable templates and shared dropdown lists.
- **Sync in real time** — Annotations save locally first, then sync automatically to Supabase and retry when back online. Reviewed images update live for everyone.
- **Track coverage** — Confirm the full retrieval with **Set inventory**, save a frame or marked range as one Empty annotation with **No activity**, and use **Manage App → Progress** for coverage, reviewer and species counts, quality flags, second opinions, and CSV export.
- **Manage the project** — Search and export annotations as CSV, edit cameras, locations, species, and templates, and review the audit log in the Manage App dashboard.

## Get started

Download the Windows or macOS installer from [Releases](https://github.com/karangattu/seabird_nestcam_shiny_app/releases), open the app, enter your Synology details in the setup modal, and select **Save and Start**.

### Upgrading an existing project to 0.3.0

Back up the database and apply the [additive progress migration](supabase/migrations/202612110001_review_progress.sql) once in the Supabase SQL Editor. Until then, annotations continue syncing and progress changes wait on each device. Use **Retry progress** after upgrading. The app shares filenames when a reviewer confirms an inventory. The existing trusted-team access model still applies.

## Documentation

New to the project? Read the [User guide](docs/user-guide.qmd).

- **Reviewers:** install the app, enter the NAS settings, and record annotations.
- **Maintainers:** create the Supabase project and the NAS app account once.
- **Developers:** run the app from source, test the connections, and build an installer.

The guide source is docs/user-guide.qmd (Quarto). Screenshots live in docs/guide-images/.
Install Quarto, then run `npm run docs:build` to render docs/user-guide.html and docs/user-guide.pdf.
The Pages workflow in .github/workflows/pages.yml renders and publishes the guide on each push to main that changes docs.
Enable Pages once in the repository settings with Source: GitHub Actions.

---

<sub>Built with Next.js, Supabase, and Electron.</sub>
