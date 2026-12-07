import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AnnotationWorkspace } from "./AnnotationWorkspace";
import type { AnnotationRecord } from "@/lib/annotation-data";

import { realtime } from "@/test/realtime";

vi.mock("@/lib/supabase", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/supabase")>();
  const { mockRealtime } = await import("@/test/realtime");
  return { ...original, supabase: mockRealtime(original.supabase) };
});
beforeEach(() => realtime.reset());

const storedAnnotation: AnnotationRecord = {
  "Start Filename": "image-001.jpg",
  "End Filename": "image-002.jpg",
  "Camera Location": "WAIA_TC_RED1884",
  "Camera Unit": "KDOFAW015",
  "Retrieval Date": "2026-04-24",
  Category: "seabird",
  Species: "BFAL",
  Age: "AHY",
  Banded: "no",
  Behavior: "sight",
  Quality: "",
  "Sequence Start Time": "2026-04-24 10:00:00",
  "Sequence End Time": "2026-04-24 10:01:00",
  "Is Single Image": "false",
  "Reviewer Name": "maddy_hartshorn",
  Notes: "Initial note",
};

describe("AnnotationWorkspace", () => {
  test("opens management from a button labeled Manage App", async () => {
    const user = userEvent.setup();
    const onOpenDashboard = vi.fn();
    render(<AnnotationWorkspace onOpenDashboard={onOpenDashboard} />);

    await user.click(screen.getByRole("button", { name: "Manage App" }));
    expect(onOpenDashboard).toHaveBeenCalledOnce();
  });

  test("shows uploaded images in contain mode so the whole frame is visible", async () => {
    const user = userEvent.setup();
    render(<AnnotationWorkspace />);

    const file = new File(["image"], "wide-frame.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText(/add nest camera images/i), file);

    const image = await screen.findByAltText("wide-frame.jpg");
    expect(image).toHaveClass("viewer-image--contain");
  });

  test("can edit and delete a saved local annotation", async () => {
    window.localStorage.setItem(
      "seabird-nestcam-annotations-v1",
      JSON.stringify([storedAnnotation]),
    );

    const user = userEvent.setup();
    render(<AnnotationWorkspace />);

    await waitFor(() => {
      expect(within(screen.getByRole("table")).getByText("BFAL")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /edit annotation/i }));

    expect(screen.getByRole("button", { name: /update annotation/i })).toBeEnabled();
    expect(screen.getByDisplayValue("Initial note")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /delete annotation/i }));

    await waitFor(() => {
      expect(within(screen.getByRole("table")).queryByText("BFAL")).not.toBeInTheDocument();
    });
  });

  test("does not intercept shortcuts when modifier keys like Cmd or Ctrl are held", async () => {
    const user = userEvent.setup();
    render(<AnnotationWorkspace />);

    const file = new File(["image"], "frame-1.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText(/add nest camera images/i), file);
    await screen.findByAltText("frame-1.jpg");

    const cmdSEvent = new KeyboardEvent("keydown", {
      key: "s",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(cmdSEvent);
    expect(cmdSEvent.defaultPrevented).toBe(false);

    const normalSEvent = new KeyboardEvent("keydown", {
      key: "s",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      window.dispatchEvent(normalSEvent);
    });
    expect(normalSEvent.defaultPrevented).toBe(true);
  });

  test("displays Supabase database status and does not render Google Sheets UI", () => {
    render(<AnnotationWorkspace />);

    expect(screen.getByText("Database")).toBeInTheDocument();
    expect(screen.getByText("Supabase")).toBeInTheDocument();
    expect(screen.queryByText(/supabase \+ sheets/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sheet rows/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/assignments/i)).not.toBeInTheDocument();
  });

  test("applies template values and switches between seabird, native_bird, and predator categories", async () => {
    const db: Record<string, any[]> = {
      species: [
        { id: "s1", species_code: "HAPE", common_name: "hawaiian_petrel", scientific_name: "pterodroma_sandwichensis", category: "seabird" },
        { id: "s2", species_code: "KOLE", common_name: "kolea", scientific_name: "pluvialis_fulva", category: "native_bird" },
        { id: "s3", species_code: "FECA", common_name: "feral_cat", scientific_name: "felis_catus", category: "predator" },
      ],
      behaviors: [{ id: "b1", name: "ground_call" }],
      age: [{ id: "a1", code: "HY", age: "hatch_year" }],
      banded: [
        { id: "bd1", banded: "yes", notes: "classify right or left" },
        { id: "bd2", banded: "no", notes: "" },
      ],
      templates: [{ id: "t1", label: "HAPE - HY - ground_call (banded: yes)", species: "HAPE", age: "HY", behavior: "ground_call", banded: "yes", notes: "" }],
    };
    const originalFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input, init) => {
        const table = String(input).match(/\/rest\/v1\/([^?]+)/)?.[1];
        return table && db[table] ? Response.json(db[table]) : originalFetch(input, init);
      }),
    );

    const user = userEvent.setup();
    render(<AnnotationWorkspace />);

    await screen.findByRole("option", { name: "HAPE - HY - ground_call (banded: yes)" });
    await user.selectOptions(screen.getByLabelText("Template"), "HAPE - HY - ground_call (banded: yes)");
    expect(screen.getByLabelText("Species")).toHaveValue("HAPE");
    expect(screen.getByLabelText("Age")).toHaveValue("HY");
    expect(screen.getByLabelText("Banded")).toHaveValue("yes");
    expect(screen.getByLabelText("Behavior")).toHaveValue("ground_call");

    await user.click(screen.getByRole("button", { name: "Native Bird" }));
    expect(screen.getByLabelText("Species")).toHaveValue("");
    expect(screen.getByRole("option", { name: /KOLE/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Behavior")).toHaveValue("ground_call");
  });

  test("saves quality-only annotation without species/behavior and syncs updated columns to Supabase", async () => {
    const postedBodies: Array<{ url: string; body: any }> = [];
    const db: Record<string, any[]> = {
      cameras: [{ id: "c1", name: "KDOFAW015" }],
      site_locations: [{ id: "l1", name: "WAIA_TC_RED1884" }],
      quality: [{ id: "q1", quality: "malfunction" }],
      team_members: [{ id: "m1", name: "maddy_hartshorn" }],
    };
    const originalFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input, init) => {
        const url = String(input);
        if (init?.method === "POST" && url.includes("/rest/v1/annotations")) {
          postedBodies.push({ url, body: JSON.parse(String(init.body)) });
          return Response.json([], { status: 201 });
        }
        const table = url.match(/\/rest\/v1\/([^?]+)/)?.[1];
        return table && db[table] ? Response.json(db[table]) : originalFetch(input, init);
      }),
    );

    const user = userEvent.setup();
    render(<AnnotationWorkspace />);

    await screen.findByRole("option", { name: "WAIA_TC_RED1884" });
    await screen.findByRole("option", { name: "KDOFAW015" });
    await screen.findByRole("option", { name: "malfunction" });

    const file = new File(["image"], "malfunction-001.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText(/add nest camera images/i), file);
    await screen.findByAltText("malfunction-001.jpg");

    await user.click(screen.getByRole("button", { name: /single/i }));
    await user.selectOptions(screen.getByLabelText("Camera Location"), "WAIA_TC_RED1884");
    await user.selectOptions(screen.getByLabelText("Camera Unit"), "KDOFAW015");
    await user.selectOptions(screen.getByLabelText("Quality"), "malfunction");
    await user.type(screen.getByLabelText("Reviewer"), "maddy_hartshorn");

    const saveBtn = screen.getByRole("button", { name: /save annotation/i });
    expect(saveBtn).toBeEnabled();
    await user.click(saveBtn);

    expect(within(screen.getByRole("table")).getByText("Quality (malfunction)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /sync annotations/i }));

    await waitFor(() => {
      expect(postedBodies).toHaveLength(1);
    });
    expect(postedBodies[0].body[0]).toMatchObject({
      start_filename: "malfunction-001.jpg",
      end_filename: "malfunction-001.jpg",
      camera_location: "WAIA_TC_RED1884",
      camera_unit: "KDOFAW015",
      category: "quality",
      quality: "malfunction",
      reviewer_name: "maddy_hartshorn",
    });
  });
});

test("browses NAS folders and selects a new image source", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname === "/api/synology/folders") {
      const folder = url.searchParams.get("folder") || "/volume1/cameras/2024";
      const folders = folder === "/volume1/cameras" ? [{ name: "2025", path: "/volume1/cameras/2025" }] : [];
      return Response.json({ folder, folders, parentFolder: folder === "/volume1" ? null : "/volume1/cameras" });
    }
    if (url.pathname === "/api/synology/list") {
      if (url.searchParams.get("folder") !== "/volume1/cameras/2025") return Response.json({}, { status: 400 });
      return Response.json({
        configured: true,
        images: [{ name: "new-frame.jpg", path: "/volume1/cameras/2025/new-frame.jpg", size: 42, captureTime: "", url: "/api/synology/image?path=frame" }],
      });
    }
    return Response.json({ configured: false, headers: [], rows: [] });
  }));
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await user.click(screen.getByRole("button", { name: "Browse folders" }));
  await screen.findByText("/volume1/cameras/2024");
  await user.click(screen.getByRole("button", { name: "Up one folder" }));
  await user.click(await screen.findByRole("button", { name: "Open 2025" }));
  await screen.findByText("/volume1/cameras/2025");
  await user.click(screen.getByRole("button", { name: "Use this folder" }));
  expect(screen.getByLabelText("Folder path")).toHaveValue("/volume1/cameras/2025");
  expect(screen.queryByRole("region", { name: "Choose NAS folder" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Load NAS images" }));
  expect(await screen.findByAltText("new-frame.jpg")).toBeInTheDocument();
});

test("shows folder connection errors and allows retry or cancel", async () => {
  let failed = true;
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    if (String(input).startsWith("/api/synology/folders")) {
      if (failed) return Response.json({ message: "The NAS is offline." }, { status: 502 });
      return Response.json({ folder: "/volume1", parentFolder: null, folders: [] });
    }
    return Response.json({ configured: false, headers: [], rows: [] });
  }));
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await user.click(screen.getByRole("button", { name: "Browse folders" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The NAS is offline.");
  expect(screen.getByRole("button", { name: "Use this folder" })).toBeDisabled();
  failed = false;
  await user.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("No subfolders in this folder.");
  expect(screen.getByRole("button", { name: "Up one folder" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByLabelText("Folder path")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Browse folders" })).toHaveFocus();
});

test("refreshes every workspace choice list without replacing the annotation draft", async () => {
  const rows: Record<string, any[]> = {
    cameras: [{ id: "c1", name: "CAM-1" }],
    site_locations: [{ id: "l1", name: "Site A" }],
    team_members: [{ id: "m1", name: "Reviewer A" }],
    species: [{ id: "s1", species_code: "BRDA", common_name: "bird_a", scientific_name: "avis_a", category: "seabird" }],
    behaviors: [{ id: "b1", name: "resting" }],
    age: [{ id: "a1", age: "adult", code: "AD" }],
    banded: [{ id: "bd1", banded: "no", notes: "" }],
    quality: [{ id: "q1", quality: "start_good" }],
    templates: [{ id: "t1", label: "Template A", species: "BRDA", age: "AD", behavior: "resting", banded: "no" }],
  };
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    const table = String(url).match(/\/rest\/v1\/([^?]+)/)?.[1];
    return table && rows[table] ? Response.json(rows[table]) : originalFetch(url, init);
  }));
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await screen.findByRole("option", { name: "CAM-1" });
  await user.type(screen.getByLabelText("Notes"), "Keep this draft");
  const changes = [
    ["cameras", [{ id: "c2", name: "CAM-2" }], "CAM-2"],
    ["site_locations", [{ id: "l2", name: "Site B" }], "Site B"],
    ["team_members", [{ id: "m2", name: "Reviewer B" }], "Reviewer B"],
    ["species", [{ id: "s2", species_code: "BRDB", common_name: "bird_b", scientific_name: "avis_b", category: "seabird" }], /BRDB/],
    ["behaviors", [{ id: "b2", name: "flying" }], "flying"],
    ["age", [{ id: "a2", age: "hatch_year", code: "HY" }], /HY/],
    ["banded", [{ id: "bd2", banded: "yes", notes: "right leg" }], /yes/],
    ["quality", [{ id: "q2", quality: "no_flash" }], "no_flash"],
    ["templates", [{ id: "t2", label: "Template B", species: "BRDB", age: "HY", behavior: "flying", banded: "yes" }], "Template B"],
  ] as const;
  for (const [table, values, label] of changes) {
    rows[table] = [...values];
    act(() => realtime.emit(table));
    if (table === "team_members") {
      await waitFor(() => expect(document.querySelector(`#reviewer-options option[value="${label}"]`)).toBeInTheDocument());
    } else {
      await screen.findByRole("option", { name: label });
    }
  }
  expect(screen.getByLabelText("Notes")).toHaveValue("Keep this draft");
  rows.cameras = [];
  act(() => realtime.emit("cameras", { eventType: "DELETE", new: {}, old: { name: "CAM-2" } }));
  await waitFor(() => expect(screen.queryByRole("option", { name: "CAM-2" })).not.toBeInTheDocument());
  expect(within(screen.getByLabelText("Camera Unit")).getAllByRole("option")).toHaveLength(1);
});

test("uses a NAS thumbnail and falls back to the full image if the thumbnail fails", async () => {
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    if (String(input).startsWith("/api/synology/list")) {
      return Response.json({
        configured: true,
        images: [{ name: "frame.jpg", path: "/volume1/frame.jpg", size: 100, captureTime: "", url: "/api/synology/image?path=frame", thumbnailUrl: "/api/synology/image?path=frame&thumbnail=1" }],
      });
    }
    return originalFetch(input, init);
  }));
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await user.click(screen.getByRole("button", { name: "Load NAS images" }));
  await screen.findByAltText("frame.jpg");
  const thumbnail = document.querySelector('img[src*="thumbnail=1"]');
  expect(thumbnail).toBeInTheDocument();
  fireEvent.error(thumbnail!);
  expect(thumbnail).toHaveAttribute("src", "/api/synology/image?path=frame");
});
