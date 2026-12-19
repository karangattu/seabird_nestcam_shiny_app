# Seabird NestCam Annotation: beginner guide

This guide helps a new user install the app, enter the required settings, and record the first annotation.
The guide also helps a maintainer create the shared database and the NAS account for a team.
A developer section explains how to run the app from the source code.

## Choose your path

| Your role | Do this path | You need |
| --- | --- | --- |
| Reviewer | [Path A: use the desktop app](#path-a-use-the-desktop-app-as-a-reviewer) | Values from your project maintainer |
| Maintainer | [Path B: create the team setup](#path-b-create-the-team-setup-once) then Path A | Supabase account and NAS admin access |
| Developer | [Path C: run the app from source](#path-c-run-the-app-from-source-code) | Node.js 22, Git, Supabase values, NAS values as needed |

Path A gives the complete workflow for daily review work.
Path B creates the shared database and NAS account that Path A uses.
Path C is for a local test, a website deployment, or a desktop installer build.

## Before you start

Ask the project maintainer for these values before you install the app.
Keep a written copy in a password manager or a private team note.

- NAS URL, for example `http://192.168.12.166:5000` or `https://your-nas.example.com`.
- NAS port, if the NAS URL has no port.
- NAS username and NAS password for the app account.
- Default image folder on the NAS, for example `/volume1/camera-folder`.
- Allowed folder prefix, for example `/volume1`.
- Your reviewer name. The app records this name with each annotation.
- Supabase URL and publishable key, only for a maintainer or a developer.

> **Note:** The app has no login screen.
> The reviewer name is a text field.
> The template in [the schema file](../supabase/schema.sql) permits public read and write access to the tables.
> Use this setup only for a trusted team and a private project.
> A maintainer must change the database policies before the app holds private data.

---

## Path A: use the desktop app as a reviewer

This path needs no source code and no Supabase values from you.
The desktop installer contains the database connection from the build step.
You enter only the NAS settings at the first start.

### Step A1. Install the app

1. Open the [GitHub Releases page](https://github.com/karangattu/seabird_nestcam_shiny_app/releases).
2. Download the Windows installer or the macOS disk image for your computer.
3. Open the installer file and complete the installation steps.
4. Open **Seabird NestCam Annotation** from your applications list.

The app starts a small local server on your computer.
Keep the app open while you annotate images.
Close the app window to stop the local server and quit the app.

### Step A2. Enter the NAS settings at the first start

At the first start, the app shows an **App Settings** window.
The window title is **Settings required** until you save valid settings.
Complete each field in the table below.
Select **Save and Start**.
The main app window opens after the local server starts.

| Field | Required | Enter this value |
| --- | --- | --- |
| NAS URL | Yes | The NAS address from your maintainer. |
| NAS port override | No | Leave the field blank if the NAS URL has a port. |
| NAS username | Yes | The dedicated app account from your maintainer. |
| NAS password | Yes | The password for that app account. |
| Default image folder | Yes | The camera folder path from your maintainer. |
| Allowed folder prefix | No | The parent path for camera folders. The default value is `/volume1`. |
| Verify HTTPS certificates | No | Keep the box selected. Clear the box only if your maintainer instructs you to do so. |
| Save these settings on this computer | No | Keep the box selected to reuse the settings at the next start. |

The default values in the window are examples from the project template.
Replace each example value with the value from your maintainer.

If you close the App Settings window before you select **Save and Start**, the app quits.
Open the app again and complete the settings window.

Connect to the same local network or VPN as the NAS before you continue.
A private NAS address does not work from a different network.

### Step A3. Load images

You can load images from your computer or from the Synology NAS.

**Load local images**

1. Drag image files or a folder onto the image source panel.
2. Or select **Add nest camera images** and select your files.
3. The app accepts JPG, PNG, and WebP images.

**Load images from the Synology NAS**

1. Make sure that the folder path shows the starting folder from Step A2.
2. Select a folder with the folder picker, or type a valid folder path.
3. Leave **Page size** at 300 unless you need smaller or larger requests. The app loads the remaining pages in the background.
4. Select **Load NAS images**.
5. Watch the progress bar while the app indexes the images. You can cancel an import and retry indexing if needed.

If **Browse folders** times out, check the NAS address, port and VPN. If you know the folder path, paste it into **Folder path** and select **Load NAS images**. For a mounted or synced folder, use **Add nest camera images** or drag the files into the app.

The source panel collapses after images load.
Select **Change source** to load a different folder or different files.

**Before you review**

Open **Session** and check your camera location, camera unit, retrieval date, reviewer name, and camera timezone. A reviewed badge applies only to that location, unit, retrieval date, and filename. Load one retrieval at a time. If filenames repeat in the selection, resolve the duplicates before saving.

Enter a frame number, filename, or file modification date (`YYYY-MM-DD`) and select **Go**. Search covers the frames loaded so far. Choose **Retry indexing** after an interruption. If the folder contents changed, reload the folder.

Select **Set inventory** only when the entire retrieval is loaded. Confirmation replaces the ordered filename list for this camera and date. Photos and folder paths stay out of the shared inventory.

**Continue later**

Return from **Manage App** to keep your place. After reopening the app, select **Resume review**. For local files, select the same files again. The app checks filenames, sizes, and modification times before restoring your marks. Playback resumes paused. The browser stores the last session on this device.

After loading a folder, choose **Resume latest** to refresh saved annotations for the camera and retrieval. The viewer jumps to the frame after the latest annotated capture time, leaving earlier gaps alone. It waits for the next NAS page if needed. Choose **Unreviewed** to skip reviewed images during navigation, playback and saving. Return to **All** to revisit a tagged frame.

Use **Pop out** to move the photo to a second monitor. Choose **Fullscreen** in the new window for a full-frame view. Press Escape to exit fullscreen. Select **Dock** or close the window to return the image to the workspace.

### Step A4. Mark a sequence and save an annotation

1. Use the `←` and `→` arrow keys to step through the images.
2. Press `Space` to play or pause the sequence preview.
3. Go to the first frame of the event.
4. Press `S` to mark the start frame.
5. Go to the last frame of the event.
6. Press `E` to mark the end frame.
7. For one frame only, go to that frame and press `I` instead of `S` and `E`.
8. Complete the annotation form on the right side of the window.
9. Select **Save annotation** or press **Ctrl + Enter** (Windows) or **Cmd + Enter** (Mac). Enable **Save and next unreviewed** to skip reviewed frames.

Choose a **Target species** to restrict templates, pins and recent choices to that species. Choose **All** to see the other species again. **Banded** defaults to **no**. Under **Session**, use **Save current defaults** to remember age, banded status and quality on this device.

Select a template and click the star to pin it for that species. Click a pin to apply it, or click the filled star to unpin the selected template. Short names keep the age code and show **Banded** for banded birds. Team-written labels stay intact.

Expand **Observation** to edit species details, age, banded status or behavior. Click a missing-field message to jump to the first incomplete field. Collapsing a section keeps your entries.

Use **Sidebar settings** beside **Reset Form** to choose **Compact** or **Expanded**, set which sections open by default, and show or hide controls, shortcuts and short names. This browser remembers your settings and pins.

**Good Placement** and **Bad Placement** set data quality. Choose **Bad Placement** for optional details such as **No Flash** or **Constant Trigger**. The app saves one quality value per sequence and keeps it selected for the next save. Select the same issue again to return to **Bad Placement**. Switch to **Good Placement** to clear the issue.

The viewer reads the original EXIF time if available. Times with a recorded offset and file modification times display in the selected camera timezone (Hawaii by default). Without an offset, the app keeps the camera clock reading. **File modified** indicates a fallback. Check times if the end precedes the start or the sequence exceeds one hour. You can edit both times before saving.

For a single empty photo, clear the marks and select **No activity**. For a sequence, mark the first frame with `S` and the last with `E`, select **No activity**, and confirm the frame count. The app saves one **Empty** annotation for the entire selection, even if it spans a long time gap. It includes the timestamps, data quality and notes, and leaves age, banded status and behavior blank.

The annotation appears in **Saved annotations** and CSV exports. **Undo no activity** removes the latest manual Empty entry for your reviewer and retrieval. Earlier no-activity decisions from before v0.5.1 still count toward coverage and can be undone. They remain in their original format.

Once wildlife sequences are saved, select **Bulk tag empty** while online. Review the preview and set the gap in minutes. A gap greater than the threshold (two minutes by default), a clock reset, a missing time or a reviewed frame starts a new sequence. Local files use camera EXIF times when available and fall back to file times. NAS folders use file times by default. Enable EXIF for a NAS folder if copying changed the timestamps. This downloads each image.

Confirm the frame and sequence counts to save Empty annotations. **Undo bulk empty** removes the last batch in the current session. Empty sequences contribute to coverage and do not count as wildlife observations.

Use the flag on a synced row in **Saved annotations** to request a second opinion. Open **Manage App → Progress** to review or resolve requests.

The form has these fields:

| Field | Required rule |
| --- | --- |
| Camera Location and Camera Unit | Both fields are required. |
| Retrieval Date | This field is required. |
| Reviewer Name | This field is required. Enter your team name. |
| Species and Behavior | Both fields are required for observations with Good Placement or no quality selected. |
| Quality | Choose Bad Placement to record a camera problem. A specific issue is optional. |
| Template | Optional. A template fills common species, age, behavior, and banded values. |
| Category, Age, Banded, and Notes | Optional in most workflows. Complete these fields for your project protocol. |

The Save button stays disabled until the required fields pass the form rules.
The app shows the missing field names in the form alert area.
The app moves to the frame after the end frame after a save.

### Step A5. Read the sync state

Each save goes to the local browser storage first.
The app then syncs the annotation to Supabase in the background.
Teammates see the reviewed state in the app after a successful sync.

The saved annotations table shows one badge per row:

| Badge | Meaning | Action |
| --- | --- | --- |
| Synced | Supabase holds the row. | No action is necessary. |
| Syncing… | The app sends the row now. | Wait for the badge to change. |
| Pending or Offline | The app holds the row on this computer. | Reconnect the network. The app retries on its own. |
| Failed | The last sync attempt failed. | Select **Retry sync** or **Sync now** in the header bar. |

> **CAUTION:** Do not select **Reset Session** with Pending or Failed rows.
> Reset Session clears unsynced local rows and drafts.
> Synced rows stay in Supabase after a reset.

### Step A6. Use the image viewer tools

- Select **Adjust** to change brightness and contrast for dark night frames.
- Hold `Ctrl` or `Cmd` and scroll to zoom the current image.
- Drag the image to pan while zoomed.
- Double-click the image to open the fullscreen viewer.
- Press `0` to reset the zoom.
- Press `Esc` to close the fullscreen viewer or a dialog.
- Use the **All**, **Unreviewed**, and **Marked** filter in the thumbnail strip.
- Select **Next unreviewed** to jump to the next unreviewed image.
- Press `?` to open the in-app help guide at any time.

### Step A7. Open Manage App

Select **Manage App** in the top bar to open the management dashboard.
Changes in the dashboard go to the shared Supabase tables for the whole team.

| Tab | Use for this task |
| --- | --- |
| Progress | Filter by camera, location or date. Export coverage as CSV. Overlapping ranges count once. Unknown totals need a confirmed inventory. |
| Dropdown lists | Edit cameras, site locations, team members, age values, banded values, and quality flags. |
| Species, Behaviors & Attributes | Edit species codes, common names, scientific names, categories, and behavior names. |
| Annotation Templates | Create or edit reusable annotation templates. |
| Annotations Database | Search, filter, edit, delete, and export annotations as a CSV file. |
| Activity Log | Read the audit log for shared list and annotation changes. |

The dashboard records your name in audit log entries.
This name is an audit label only.
The name is not a password.

### Step A8. Change settings, update, or quit

- Select **Server > Settings...** in the app menu to change the NAS settings.
- Select **Server > Restart Server** in the app menu to restart the local server.
- Select **Server > Open Server Log** to open the `server.log` file.
- Select **Help > Check for Updates...** to get the latest app version.
- Close the app window to quit the app.

If the local server does not start, the error page shows recent log lines and the log path.
Send the `server.log` file to your project maintainer.

---

## Path B: create the team setup once

A maintainer completes Path B one time for each project.
Reviewers complete Path A after the maintainer sends the NAS values.

### Step B1. Create the Supabase project

1. Create an account at [supabase.com](https://supabase.com) or sign in to an existing account.
2. Create a new project and give the project a clear team name.
3. Save the database password in a password manager.
4. Open **Project Settings > API** in the Supabase dashboard.
5. Copy the **Project URL** value.
6. Copy the publishable key or anon key value.

Keep these two values for the settings in Path C or for installer builds.
The publishable key is safe to embed in a client app under the public policies in the schema.
Never use the service role key as a value for `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
Never commit a service role key to the repository.

### Step B2. Create the database tables

**Existing 0.2.21 projects** — Back up the database and verify that all existing tables were saved. Run only the [progress migration](../supabase/migrations/202612110001_review_progress.sql) in the Supabase SQL Editor. The migration adds three tables and indexes without replacing existing observations or dropdowns. Skip the seed step on an existing project.

Until the migration runs, existing annotations continue syncing. Inventory changes, older no-activity decisions and flag changes remain queued locally. After migration, select **Retry progress** below the workspace or on the Progress tab. Keep browser data intact until the pending count clears.

**New projects**

1. Open the **SQL Editor** in the Supabase dashboard.
2. Create a new query.
3. Paste the full contents of [`supabase/schema.sql`](../supabase/schema.sql).
4. Select **Run** and read the result message.
5. Make sure the editor reports no error.

The schema file creates these tables:

- `cameras`, `site_locations`, and `team_members` for shared lists.
- `species`, `behaviors`, `age`, `banded`, and `quality` for dropdown values.
- `templates` for reusable annotation templates.
- `annotations` for saved review rows.
- `review_inventories`, `review_decisions`, and `review_flags` for confirmed filenames, legacy no-activity ranges, and second opinions.
- `audit_logs` for change records from Manage App.

The schema file also enables row level security and creates public policies for each table.
Read the security note at the top of this guide before you go to production use.

> **CAUTION:** Do not run the files in `supabase/migrations/` as part of a new setup.
> One migration file reseeds shared lists and changes existing tables.
> Run a migration file only with a plan from the project maintainer and a fresh backup.
> See [Step C7](#step-c7-back-up-the-database) for the backup command.

### Step B3. Fill the shared lists

The app shows built-in fallback lists when a table has no rows.
A new project gets correct dropdown values only after you fill the tables.

**Option 1: use the seed file (developer computer)**

Complete Path C, Steps C2 to C3 first.
Then run the dry-run command from the repository root:

```bash
npm run db:seed -- --dry-run
```

Read the row counts in the terminal output.
Then run the seed command without the dry-run flag:

```bash
npm run db:seed
```

> **CAUTION:** The seed command replaces all rows in the shared list tables.
> The command deletes camera, location, species, behavior, age, banded, quality, team member, and template rows first.
> The command does not delete rows in `annotations` or `audit_logs`.
> The command creates a backup in `supabase/backups/` before the seed step by default.
> Run `npm run db:backup` first for a production project.

Edit the seed values in [`supabase/seed-data.json`](../supabase/seed-data.json) before you run the command.
A project gets correct camera and species lists only from correct seed values.

**Option 2: use Manage App**

Open the app and select **Manage App**.
Add cameras, locations, species, behaviors, team members, and templates in the dashboard tabs.
All reviewers see the new values after a refresh.
Real-time updates push most list changes to open app windows.

### Step B4. Create the NAS app account

Ask the NAS administrator to complete these tasks in Synology DSM:

1. Create a separate user account for the NestCam app.
2. Grant the app account **File Station** access.
3. Grant the app account read access to the shared folder with the camera images.
4. Make sure that you have the absolute folder path for File Station, for example `/volume1/camera-folder`.
5. Make sure that you have the DSM address and port for this network.
   Examples are port `5000` for HTTP and port `5001` for HTTPS.
6. Make sure that you have the allowed folder prefix as the parent path, for example `/volume1`.

Do not give reviewers a personal administrator account.
A read-only app account limits the damage from a disclosed password.

### Step B5. Send the starter values to reviewers

Copy the block below to each reviewer.
Replace each placeholder value before you send the block.

```text
NAS URL: <for example http://192.168.12.166:5000>
NAS port override: <leave blank if the NAS URL has a port>
NAS username: <app account name>
NAS password: <app account password>
Default image folder: <for example /volume1/camera-folder>
Allowed folder prefix: <for example /volume1>
Network: <office network name or VPN name>
Reviewer name: <reviewer team name>
```

### Step B6. Keep a free Supabase project awake

Free-tier Supabase projects pause after a period with no API activity.
The repository contains a daily ping workflow in [`.github/workflows/supabase-ping.yml`](../.github/workflows/supabase-ping.yml).
The workflow runs the `npm run db:ping` command once per day.

1. Add the `NEXT_PUBLIC_SUPABASE_URL` secret to the GitHub repository.
2. Add the `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` secret to the GitHub repository.
3. Open the **Actions** tab in GitHub and run the workflow one time by hand.
4. Read the workflow log and make sure the ping step passes.

A ping command cannot revive a paused project.
Open the Supabase dashboard and restore a paused project from the dashboard.

---

## Path C: run the app from source code

### Step C1. Install the prerequisites

- Install **Node.js 22 LTS** from [nodejs.org](https://nodejs.org). The CI workflows use Node.js 22.
- Install **Git** from [git-scm.com](https://git-scm.com).
- Create the Supabase project from [Step B1](#step-b1-create-the-supabase-project) and [Step B2](#step-b2-create-the-database-tables).
- Get the NAS app account values from [Step B4](#step-b4-create-the-nas-app-account) for NAS image tests.

Open a terminal in each step below.
The commands in this section run from the repository root directory.

### Step C2. Get the code and install packages

```bash
git clone https://github.com/karangattu/seabird_nestcam_shiny_app.git
cd seabird_nestcam_shiny_app
npm ci
```

### Step C3. Create the local settings file

Copy the example settings file to a local file with the name `.env.local`.

```bash
cp .env.example .env.local
```

On Windows PowerShell, run the command below instead:

```powershell
Copy-Item .env.example .env.local
```

Open `.env.local` in a text editor.
Replace the placeholder values with the values from Path B.
Keep the `.env.local` file out of version control.
The `.gitignore` file already excludes local settings files.

The table below lists each setting name and the use case for the value.

| Setting name | Required for | Value and rule |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Normal sync | Project URL from Supabase **Project Settings > API**. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Normal sync | Publishable key from the same Supabase page. |
| `SYNOLOGY_BASE_URL` | NAS images | NAS address with `http://` or `https://` prefix. |
| `SYNOLOGY_USERNAME` | NAS images | App account name with File Station read access. |
| `SYNOLOGY_PASSWORD` | NAS images | Password for the app account. |
| `SYNOLOGY_DEFAULT_FOLDER` | NAS images | Starting folder in File Station format. The desktop app requires this field. |
| `SYNOLOGY_PORT` | NAS images | Optional. Leave the value blank if `SYNOLOGY_BASE_URL` has a port. |
| `SYNOLOGY_VERIFY_SSL` | NAS images | Optional. The default value is `true`. Set `false` only for a trusted local network. |
| `SYNOLOGY_ALLOWED_FOLDER_PREFIX` | NAS images | Optional. Set the parent path for camera folders, for example `/volume1`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Seed and backup scripts only | Optional, server-only value for maintainer scripts. Never prefix the name with `NEXT_PUBLIC_`. |

Alternative Supabase key names also work in the code.
Use the two canonical names in the first two rows for a new setup.
The code also accepts `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_ANON_KEY`.

A local file test needs no NAS values.
Drag local image files into the web app or the desktop app.
The NAS values are necessary only for the NAS image source.

Restart the development server after each change to `.env.local`.
The server reads the settings file at startup only.

### Step C4. Test the database and NAS connections

Run these commands from the repository root:

```bash
npm run db:ping
npm run check:synology
```

The database test reads one row from the `cameras` table.
A pass message shows the Supabase host name and the row count.
The NAS test signs in to File Station and lists the default folder.
A pass message shows the authentication result and the image count.

Fix each error message before you continue to Step C5.
The [Troubleshooting](#troubleshooting) section lists the common causes.

### Step C5. Run the web app

Run the development server for local work:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.
The terminal shows the local address for the server.

Run a production build and the production server for a small deployment:

```bash
npm run build
npm run start
```

Set the same environment values on the production host before you run the build.
A hosted web server must reach the NAS over HTTPS.
A private LAN address works only from the same network or VPN.

### Step C6. Run the desktop app in development mode

```bash
npm run desktop:dev
```

The command builds the web app, prepares the desktop runtime, and opens the Electron app.
The desktop app shows the App Settings window at the first start, as in Path A.
Development builds disable the app auto-updater.

### Step C7. Back up the database

Run the backup command before a seed run or a migration:

```bash
npm run db:backup
```

The command writes one JSON file per table to `supabase/backups/<timestamp>/`.
The command also writes a `manifest.json` file with row counts.
The `.gitignore` file excludes the `supabase/backups/` directory from version control.
Copy the backup folder to a separate location for a production project.

### Step C8. Build a desktop installer

The build embeds the Supabase settings in the installer.
Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` before the build.
The values can come from the shell environment or from `.env.local`.
The `desktop:prepare` step copies the two values to `desktop-runtime/server/.env`.
Reviewers enter only the NAS settings in the installed app.

Build an unpacked app in the `release/` folder for a smoke test:

```bash
npm run desktop:pack
```

Build the platform installer for the current operating system:

```bash
npm run desktop:dist
```

Build Windows installers on Windows and macOS installers on macOS.
The CI workflow in [`.github/workflows/desktop-build.yml`](../.github/workflows/desktop-build.yml) builds both platforms on matching hosted runners.
The workflow reads the Supabase values from GitHub repository secrets.

### Step C9. Run the project tests

Run the same controls as the CI workflow before you publish a change:

```bash
npm run typecheck
npm test
npm run build
```

### Project map for developers

| Folder | Contents |
| --- | --- |
| `src/app/` | Next.js pages and API routes for config and Synology. |
| `src/components/` | Annotation workspace, image viewer, help dialog, and Manage App dashboard. |
| `src/lib/` | Supabase client, Synology client, choices, realtime sync, and audit logging. |
| `desktop/` | Electron main process, settings form, runtime helpers, and auto-updater. |
| `scripts/` | Database ping, seed, and backup commands, plus Synology and desktop build helpers. |
| `supabase/` | SQL schema, migration files, and seed data. |
| `public/` | App icons, offline page, and the service worker. |

---

## Keyboard shortcut cheat sheet

The in-app help dialog lists the same shortcuts.
Press `?` in the workspace to open the help dialog.
Shortcuts do not fire while you type in a form field.

| Keys | Action |
| --- | --- |
| `←` / `→` | Previous or next image |
| `S` | Mark or clear the start image |
| `E` | Mark or clear the end image |
| `I` | Toggle single image mode for the current frame |
| `Space` | Play or pause the sequence preview |
| `Ctrl` or `Cmd` + `Enter` | Save a complete annotation and advance |
| `Ctrl` or `Cmd` + scroll | Zoom the image |
| Double-click | Open the fullscreen viewer |
| `0` / `Esc` | Reset zoom, or close fullscreen and dialogs |
| `?` | Open the help guide |

## Troubleshooting

| Symptom | First action |
| --- | --- |
| App Settings window rejects a save | Complete each required field in [Step A2](#step-a2-enter-the-nas-settings-at-the-first-start). The window shows the missing settings in the alert text. |
| Desktop app shows a server start error | Select **Server > Open Server Log**. Send the `server.log` file to the maintainer. Select **Server > Restart Server** after a settings fix. |
| NAS load times out | Connect to the same network or VPN as the NAS. Ask the maintainer to make sure the NAS URL and port match the working DSM address. Developers run `npm run check:synology`. |
| NAS load reports a refused connection | Ask the NAS administrator to make sure the DSM or File Station port is correct and open from your computer. |
| NAS load reports a certificate error | Use the HTTP NAS address on a trusted local network for a test. Or ask the maintainer about certificate settings for the NAS. Set `SYNOLOGY_VERIFY_SSL=false` only on a trusted network. |
| NAS load reports a folder access error | Ask the NAS administrator to grant the app account read access to the shared folder. Make sure the folder path is inside the allowed folder prefix. |
| NAS folder shows no images | Open the folder in File Station and make sure the folder holds JPG, PNG, or WebP files directly. The page size limits each request. The app loads later pages automatically. |
| Annotations stay Pending or Failed | Restore the network connection. Select **Retry sync** or **Sync now**. Developers run `npm run db:ping` and read the error text. A paused free-tier project needs a restore in the Supabase dashboard. |
| Dropdown lists look empty or wrong | Make sure the schema from [Step B2](#step-b2-create-the-database-tables) ran without errors. Fill the tables from [Step B3](#step-b3-fill-the-shared-lists). Developers run `npm run db:ping`. |
| Desktop sync fails after a fresh install | The installer build had no Supabase values. Rebuild the installer with the values from [Step C8](#step-c8-build-a-desktop-installer). |
| App update check finds no update | Select **Help > Check for Updates...** in the desktop app. Or open the [GitHub Releases page](https://github.com/karangattu/seabird_nestcam_shiny_app/releases) and compare version numbers. |

## Glossary

| Term | Meaning in this project |
| --- | --- |
| NAS | A network storage device on your local network or VPN. |
| DSM | The Synology DiskStation Manager web interface for NAS administration. |
| File Station | The Synology app for file and folder access through the NAS API. |
| Supabase | The hosted PostgreSQL database and real-time sync service for the team data. |
| Publishable key | The client-side Supabase key for browser and desktop app access. |
| Annotation | One saved review row with start and end filenames and structured details. |
| Sequence | A range of frames from a start frame to an end frame. |
| Template | A saved set of form values for a common observation type. |
| Audit log | The `audit_logs` table with a record of Manage App changes. |

## Get help

Press `?` in the annotation workspace for the in-app help guide.
The help dialog covers the review workflow, sync states, and viewer tools.
For a desktop server problem, send the `server.log` file to the project maintainer.
Include your app version, your operating system, and the exact error text in the message.