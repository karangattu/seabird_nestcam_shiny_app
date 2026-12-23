import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AnnotationWorkspace } from "./AnnotationWorkspace";
import { ReviewProgressProvider } from "./ReviewProgress";
import { isTypingTarget } from "./workspace/types";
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
    await waitFor(() => expect(screen.queryByText("Reading capture time…")).toBeNull());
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

    await screen.findByRole("option", { name: "HAPE · HY · Ground call · Banded" });
    await user.click(screen.getByRole("button", { name: /^Observation/ }));
    await user.selectOptions(screen.getByLabelText("Template"), "HAPE - HY - ground_call (banded: yes)");
    expect(screen.getByLabelText("Species")).toHaveValue("HAPE");
    expect(screen.getByLabelText("Age")).toHaveValue("HY");
    expect(screen.getByLabelText("Banded")).toHaveValue("yes");
    expect(screen.getByLabelText("Behavior")).toHaveValue("ground_call");

    await user.click(screen.getByRole("button", { name: "Native Bird" }));
    expect(screen.getByLabelText("Species")).toHaveValue("");
    expect(within(screen.getByLabelText("Species")).getByRole("option", { name: /KOLE/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Behavior")).toHaveValue("ground_call");
  });

  test("saves quality-only annotation without species/behavior and auto-syncs updated columns with UUID to Supabase", async () => {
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
    expect(screen.queryByRole("button", { name: "Malfunction" })).toBeNull();

    const file = new File(["image"], "malfunction-001.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText(/add nest camera images/i), file);
    await screen.findByAltText("malfunction-001.jpg");

    await user.click(screen.getByRole("button", { name: /single/i }));
    await user.selectOptions(screen.getByLabelText("Camera Location"), "WAIA_TC_RED1884");
    await user.selectOptions(screen.getByLabelText("Camera Unit"), "KDOFAW015");
    await user.click(screen.getByRole("button", { name: "Bad Placement" }));
    await user.click(screen.getByRole("button", { name: "Malfunction" }));
    await user.type(screen.getByLabelText("Reviewer"), "maddy_hartshorn");

    const saveBtn = screen.getByRole("button", { name: /save annotation/i });
    expect(saveBtn).toBeEnabled();
    await user.click(saveBtn);

    expect(within(screen.getByRole("table")).getByText("Quality (Malfunction)")).toBeInTheDocument();
    expect(screen.getByRole("button", {name:"Bad Placement"})).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", {name:"Malfunction"})).toHaveAttribute("aria-pressed", "true");

    await waitFor(() => {
      expect(postedBodies).toHaveLength(1);
    });
    expect(postedBodies[0].url).toContain("on_conflict=id");
    expect(postedBodies[0].body[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(postedBodies[0].body[0]).toMatchObject({
      start_filename: "malfunction-001.jpg",
      end_filename: "malfunction-001.jpg",
      camera_location: "WAIA_TC_RED1884",
      camera_unit: "KDOFAW015",
      category: "quality",
      quality: "malfunction",
      reviewer_name: "maddy_hartshorn",
    });
    await waitFor(() => {
      expect(within(screen.getByRole("table")).getByText("Synced")).toBeInTheDocument();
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
  await user.click(screen.getByRole("button", { name: /^Observation/ }));
  await user.click(screen.getByRole("button", { name: /^Notes/ }));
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
    } else if (table === "quality") {
      await user.click(screen.getByRole("button", { name: "Bad Placement" }));
      await screen.findByRole("button", { name: "No Flash" });
    } else if (table === "species") {
      await within(screen.getByLabelText("Species")).findByRole("option", { name: label });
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

test("supports zoom controls, keyboard zoom reset, and brightness/contrast adjustments", async () => {
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);

  const file = new File(["image"], "zoom-frame.jpg", { type: "image/jpeg" });
  await user.upload(screen.getByLabelText(/add nest camera images/i), file);
  const img = await screen.findByAltText("zoom-frame.jpg");
  expect(img).toHaveClass("viewer-image--contain");

  await user.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("150%");
  expect(img.style.transform).toContain("scale(1.5)");

  // Keyboard '0' resets zoom to 100%
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true, cancelable: true }));
  });
  expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");

  // Zoom again and reset via Escape
  await user.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("150%");
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");

  // Brightness & contrast adjustments apply CSS filter
  await user.click(screen.getByRole("button", { name: "Image adjustments" }));
  const brightnessSlider = screen.getByLabelText("Brightness");
  const contrastSlider = screen.getByLabelText("Contrast");
  fireEvent.change(brightnessSlider, { target: { value: "130" } });
  fireEvent.change(contrastSlider, { target: { value: "120" } });
  expect(img.style.filter).toBe("brightness(130%) contrast(120%)");
});

test("plays sequence frames and automatically pauses when S mark key is pressed", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<AnnotationWorkspace />);

    const files = [
      new File(["1"], "frame-01.jpg", { type: "image/jpeg" }),
      new File(["2"], "frame-02.jpg", { type: "image/jpeg" }),
      new File(["3"], "frame-03.jpg", { type: "image/jpeg" }),
    ];
    await user.upload(screen.getByLabelText(/add nest camera images/i), files);
    await screen.findByAltText("frame-01.jpg");

    await user.click(screen.getByRole("button", { name: "Play sequence" }));
    expect(screen.getByRole("button", { name: "Pause playback" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(550);
    });
    expect(await screen.findByAltText("frame-02.jpg")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true }));
    });
    expect(screen.getByRole("button", { name: "Play sequence" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^start$/i })).toHaveClass("active");
    await waitFor(() => expect(screen.queryByText("Reading capture time…")).toBeNull());
  } finally {
    vi.useRealTimers();
  }
});

test("preloads next and previous Synology images around the current index", async () => {
  const preloadedSrcs: string[] = [];
  const OriginalImage = globalThis.Image;
  class MockImage {
    set src(value: string) {
      preloadedSrcs.push(value);
    }
  }
  vi.stubGlobal("Image", MockImage);

  try {
    const originalFetch = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (input, init) => {
      if (String(input).startsWith("/api/synology/list")) {
        return Response.json({
          configured: true,
          images: [
            { name: "f1.jpg", path: "/volume1/f1.jpg", size: 100, captureTime: "", url: "/api/synology/image?path=f1" },
            { name: "f2.jpg", path: "/volume1/f2.jpg", size: 100, captureTime: "", url: "/api/synology/image?path=f2" },
            { name: "f3.jpg", path: "/volume1/f3.jpg", size: 100, captureTime: "", url: "/api/synology/image?path=f3" },
          ],
        });
      }
      return originalFetch(input, init);
    }));

    const user = userEvent.setup();
    render(<AnnotationWorkspace />);

    await user.click(screen.getByRole("button", { name: "Load NAS images" }));
    await screen.findByAltText("f1.jpg");

    expect(preloadedSrcs).toContain("/api/synology/image?path=f2");

    await user.click(screen.getByRole("button", { name: "Next image" }));
    await screen.findByAltText("f2.jpg");

    expect(preloadedSrcs).toContain("/api/synology/image?path=f1");
    expect(preloadedSrcs).toContain("/api/synology/image?path=f3");
  } finally {
    vi.stubGlobal("Image", OriginalImage);
  }
});

test("collapses image source after loading and allows re-expanding, filters thumbnails, highlights marked range, and shows unsynced count badge", async () => {
  const originalFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const url = String(input);
      if (url.includes("/site_locations?")) return Response.json([{name:storedAnnotation["Camera Location"]}]);
      if (url.includes("/cameras?")) return Response.json([{name:storedAnnotation["Camera Unit"]}]);
      if (init?.method === "POST" && url.includes("/rest/v1/annotations")) {
        return Response.json({ message: "Network offline" }, { status: 503 });
      }
      return originalFetch(input, init);
    }),
  );

  window.localStorage.setItem(
    "seabird-nestcam-annotations-v1",
    JSON.stringify([
      {
        ...storedAnnotation,
        "Start Filename": "img-01.jpg",
        "End Filename": "img-01.jpg",
      },
    ]),
  );

  const user = userEvent.setup();
  render(<AnnotationWorkspace />);

  // Source starts expanded before loading
  expect(screen.getByLabelText(/add nest camera images/i)).toBeInTheDocument();

  // Failed auto-sync surfaces unsynced badge count on both Retry sync controls
  await waitFor(() => {
    expect(screen.getAllByLabelText("1 unsynced")).toHaveLength(2);
  });

  const files = [
    new File(["1"], "img-01.jpg", { type: "image/jpeg" }),
    new File(["2"], "img-02.jpg", { type: "image/jpeg" }),
    new File(["3"], "img-03.jpg", { type: "image/jpeg" }),
    new File(["4"], "img-04.jpg", { type: "image/jpeg" }),
  ];
  await user.upload(screen.getByLabelText(/add nest camera images/i), files);
  await screen.findByAltText("img-01.jpg");

  // Auto-collapsed after loading
  expect(screen.queryByRole("button", { name: "Load NAS images" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /change source/i }));
  expect(screen.getByRole("button", { name: "Load NAS images" })).toBeInTheDocument();

  // Mark range img-02 to img-04 and verify in-range highlighting
  await user.click(screen.getByRole("button", { name: "Open img-02.jpg" }));
  await user.click(screen.getByRole("button", { name: /^start$/i }));
  await user.click(screen.getByRole("button", { name: "Open img-04.jpg" }));
  await user.click(screen.getByRole("button", { name: /^end$/i }));

  expect(screen.getByRole("button", { name: "Open img-02.jpg" })).toHaveClass("in-range");
  expect(screen.getByRole("button", { name: "Open img-03.jpg" })).toHaveClass("in-range");
  expect(screen.getByRole("button", { name: "Open img-04.jpg" })).toHaveClass("in-range");
  expect(screen.getByRole("button", { name: "Open img-01.jpg" })).not.toHaveClass("in-range");

  expect(screen.getByRole("button", {name:"Unreviewed (4)"})).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("Camera Location"), storedAnnotation["Camera Location"]);
  await user.selectOptions(screen.getByLabelText("Camera Unit"), storedAnnotation["Camera Unit"]);
  fireEvent.change(screen.getByLabelText("Retrieval date"), {target:{value:storedAnnotation["Retrieval Date"]}});
  // Filter thumbnails to Unreviewed (img-01 is reviewed by stored annotation, so 3 remain)
  await user.click(screen.getByRole("button", { name: "Unreviewed (3)" }));
  expect(screen.queryByRole("button", { name: "Open img-01.jpg" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open img-02.jpg" })).toBeInTheDocument();

  // Filter thumbnails to Marked (3 in range)
  await user.click(screen.getByRole("button", { name: "Marked (3)" }));
  expect(screen.queryByRole("button", { name: "Open img-01.jpg" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open img-03.jpg" })).toBeInTheDocument();

  // Next unreviewed jumps from img-04 (index 3) wrapping around to img-02 (index 1, skipping reviewed img-01)
  await user.click(screen.getByRole("button", { name: "All (4)" }));
  await user.click(screen.getByRole("button", { name: "Next unreviewed" }));
  expect(await screen.findByAltText("img-02.jpg")).toBeInTheDocument();
});

test("does not hijack plain wheel scroll at 1x, zooms on Ctrl+Wheel, resets thumbnail filter on new batch, and keeps fullscreen open after drag-pan", async () => {
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);

  const initialFiles = [
    new File(["1"], "batch1-a.jpg", { type: "image/jpeg" }),
    new File(["2"], "batch1-b.jpg", { type: "image/jpeg" }),
  ];
  await user.upload(screen.getByLabelText(/add nest camera images/i), initialFiles);
  await screen.findByAltText("batch1-a.jpg");

  const stage = document.querySelector(".image-stage") as HTMLElement;
  expect(stage).toBeInTheDocument();

  // Plain wheel at 1x must NOT hijack scrolling
  const plainWheel = new WheelEvent("wheel", { deltaY: -120, bubbles: true, cancelable: true });
  act(() => {
    stage.dispatchEvent(plainWheel);
  });
  expect(plainWheel.defaultPrevented).toBe(false);
  expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");

  // Ctrl+Wheel (or trackpad pinch) zooms in
  const ctrlWheel = new WheelEvent("wheel", { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true });
  act(() => {
    stage.dispatchEvent(ctrlWheel);
  });
  expect(ctrlWheel.defaultPrevented).toBe(true);
  expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("125%");

  // Open fullscreen while zoomed, drag-pan on fullscreen stage, and verify click release does not dismiss fullscreen
  await user.click(screen.getByRole("button", { name: "Expand image" }));
  const fullscreenStage = document.querySelector(".fullscreen-stage") as HTMLElement;
  expect(fullscreenStage).toBeInTheDocument();

  act(() => {
    fullscreenStage.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 20, clientY: 20 }));
    fullscreenStage.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 60, clientY: 60 }));
    fullscreenStage.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0, clientX: 60, clientY: 60 }));
  });
  fireEvent.click(fullscreenStage);
  expect(document.querySelector(".fullscreen-stage")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(document.querySelector(".fullscreen-stage")).not.toBeInTheDocument();

  // Switch thumbnail filter to Marked (empty), then upload a new batch and verify filter resets to All
  await user.click(screen.getByRole("button", { name: "Marked (0)" }));
  expect(screen.getByText("No images marked yet.")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /change source/i }));
  const nextFiles = [new File(["3"], "batch2-a.jpg", { type: "image/jpeg" })];
  await user.upload(screen.getByLabelText(/add nest camera images/i), nextFiles);
  await screen.findByAltText("batch2-a.jpg");
  expect(screen.getByRole("button", { name: "All (1)" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Open batch2-a.jpg" })).toBeInTheDocument();
});

test("edits and deletes an auto-synced annotation in Supabase using the same UUID", async () => {
  const requests: Array<{ method: string; url: string; body?: any }> = [];
  const db: Record<string, any[]> = {
    cameras: [{ id: "c1", name: "KDOFAW015" }],
    site_locations: [{ id: "l1", name: "WAIA_TC_RED1884" }],
    species: [{ id: "s1", species_code: "BFAL", common_name: "black_footed_albatross", scientific_name: "", category: "seabird" }],
    behaviors: [{ id: "b1", name: "sight" }],
    team_members: [{ id: "m1", name: "maddy_hartshorn" }],
  };
  const originalFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.includes("/rest/v1/annotations") && (method === "POST" || method === "DELETE")) {
        requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        return Response.json([], { status: method === "POST" ? 201 : 200 });
      }
      if (url.includes("/rest/v1/audit_logs") && method === "POST") {
        requests.push({ method, url, body: JSON.parse(String(init?.body)) });
        return Response.json([], { status: 201 });
      }
      const table = url.match(/\/rest\/v1\/([^?]+)/)?.[1];
      return table && db[table] ? Response.json(db[table]) : originalFetch(input, init);
    }),
  );

  const user = userEvent.setup();
  render(<AnnotationWorkspace />);

  await screen.findByRole("option", { name: "KDOFAW015" });
  await user.click(screen.getByRole("button", { name: /^Observation/ }));
  await within(screen.getByLabelText("Species")).findByRole("option", { name: /BFAL/ });

  const file = new File(["1"], "nest-01.jpg", { type: "image/jpeg" });
  await user.upload(screen.getByLabelText(/add nest camera images/i), file);
  await screen.findByAltText("nest-01.jpg");

  await user.click(screen.getByRole("button", { name: /single/i }));
  await user.selectOptions(screen.getByLabelText("Camera Location"), "WAIA_TC_RED1884");
  await user.selectOptions(screen.getByLabelText("Camera Unit"), "KDOFAW015");
  await user.selectOptions(screen.getByLabelText("Species"), "BFAL");
  await user.selectOptions(screen.getByLabelText("Behavior"), "sight");
  await user.type(screen.getByLabelText("Reviewer"), "maddy_hartshorn");
  await user.click(screen.getByRole("button", { name: /^Notes/ }));
  await user.type(screen.getByLabelText("Notes"), "First draft");

  await user.click(screen.getByRole("button", { name: /save annotation/i }));

  await waitFor(() => {
    expect(requests.filter((r) => r.method === "POST" && r.url.includes("/annotations"))).toHaveLength(1);
  });
  const createdId = requests.find((r) => r.url.includes("/annotations"))!.body[0].id;
  await waitFor(() => expect(within(screen.getByRole("table")).getByText("Synced")).toBeInTheDocument());

  // Edit the synced row and save -> upserts same UUID + UPDATE audit log
  await user.click(screen.getByRole("button", { name: /edit annotation/i }));
  const notesField = screen.getByLabelText("Notes");
  await user.clear(notesField);
  await user.type(notesField, "Revised observation");
  await user.click(screen.getByRole("button", { name: /update annotation/i }));

  await waitFor(() => {
    expect(requests.filter((r) => r.method === "POST" && r.url.includes("/annotations"))).toHaveLength(2);
  });
  const secondUpsert = requests.filter((r) => r.method === "POST" && r.url.includes("/annotations"))[1];
  expect(secondUpsert.body[0].id).toBe(createdId);
  expect(secondUpsert.body[0].notes).toBe("Revised observation");
  await waitFor(() => {
    expect(requests.some((r) => r.url.includes("/audit_logs") && r.body.action === "UPDATE" && r.body.record_id === createdId)).toBe(true);
  });

  // Delete the synced row -> sends DELETE for that UUID + DELETE audit log
  await user.click(screen.getByRole("button", { name: /delete annotation/i }));
  await waitFor(() => {
    expect(requests.some((r) => r.method === "DELETE" && r.url.includes(`id=eq.${createdId}`))).toBe(true);
  });
  await waitFor(() => {
    expect(requests.some((r) => r.url.includes("/audit_logs") && r.body.action === "DELETE" && r.body.record_id === createdId)).toBe(true);
  });
  expect(within(screen.getByRole("table")).queryByText("BFAL")).not.toBeInTheDocument();
});

test("queues failed sync without looping, warns on unload, and recovers on Retry sync", async () => {
  let shouldFail = true;
  let postAttempts = 0;
  const db: Record<string, any[]> = {
    cameras: [{ id: "c1", name: "KDOFAW015" }],
    site_locations: [{ id: "l1", name: "WAIA_TC_RED1884" }],
    quality: [{ id: "q1", quality: "malfunction" }],
  };
  const originalFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const url = String(input);
      if (init?.method === "POST" && url.includes("/rest/v1/annotations")) {
        postAttempts++;
        if (shouldFail) {
          return Response.json({ message: "Temporary database outage" }, { status: 500 });
        }
        return Response.json([], { status: 201 });
      }
      const table = url.match(/\/rest\/v1\/([^?]+)/)?.[1];
      return table && db[table] ? Response.json(db[table]) : originalFetch(input, init);
    }),
  );

  const user = userEvent.setup();
  render(<AnnotationWorkspace />);

  await screen.findByRole("option", { name: "KDOFAW015" });
  const file = new File(["1"], "retry-01.jpg", { type: "image/jpeg" });
  await user.upload(screen.getByLabelText(/add nest camera images/i), file);
  await screen.findByAltText("retry-01.jpg");

  await user.click(screen.getByRole("button", { name: /single/i }));
  await user.selectOptions(screen.getByLabelText("Camera Location"), "WAIA_TC_RED1884");
  await user.selectOptions(screen.getByLabelText("Camera Unit"), "KDOFAW015");
  await user.click(screen.getByRole("button", { name: "Bad Placement" }));
  await user.click(screen.getByRole("button", { name: "Malfunction" }));
  await user.type(screen.getByLabelText("Reviewer"), "maddy_hartshorn");
  await user.click(screen.getByRole("button", { name: /save annotation/i }));

  await waitFor(() => {
    expect(within(screen.getByRole("table")).getByText("Failed")).toBeInTheDocument();
  });
  // Verify no infinite retry loop occurred after the failure
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(postAttempts).toBe(1);

  // Unload warning is active while unsynced rows exist
  const unloadWhileFailed = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unloadWhileFailed);
  expect(unloadWhileFailed.defaultPrevented).toBe(true);

  // Recover and retry manually
  shouldFail = false;
  await user.click(screen.getAllByRole("button", { name: /retry sync/i })[0]);

  await waitFor(() => {
    expect(within(screen.getByRole("table")).getByText("Synced")).toBeInTheDocument();
  });
  expect(postAttempts).toBe(2);
  expect(screen.queryByLabelText(/unsynced/)).not.toBeInTheDocument();

  const unloadAfterSync = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unloadAfterSync);
  expect(unloadAfterSync.defaultPrevented).toBe(false);
});

test("opens Help guide via button and ? key, isolates viewer shortcuts while open, and closes on Escape", async () => {
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);

  const file = new File(["1"], "help-frame.jpg", { type: "image/jpeg" });
  await user.upload(screen.getByLabelText(/add nest camera images/i), file);
  await screen.findByAltText("help-frame.jpg");

  await user.click(screen.getByRole("button", { name: "Help" }));
  expect(screen.getByRole("heading", { name: "How Seabird NestCam Works" })).toBeInTheDocument();
  expect(screen.getByText(/Auto-Sync & Offline Mode/i)).toBeInTheDocument();

  // Pressing S while Help is open must NOT mark Start on the viewer underneath
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true }));
  });
  expect(screen.getByRole("button", { name: /^start$/i })).not.toHaveClass("active");

  // Pressing Escape closes the Help dialog
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  expect(screen.queryByRole("heading", { name: "How Seabird NestCam Works" })).not.toBeInTheDocument();

  // Pressing ? opens the Help dialog again, and Got it closes it
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true, cancelable: true }));
  });
  expect(screen.getByRole("heading", { name: "How Seabird NestCam Works" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Got it" }));
  expect(screen.queryByRole("heading", { name: "How Seabird NestCam Works" })).not.toBeInTheDocument();
});

test("restores a paused local session only for the original selection", async () => {
  const user = userEvent.setup();
  const files = ["one.jpg","two.jpg"].map(name => new File(["file"], name, {type:"image/jpeg",lastModified:42}));
  const first = render(<AnnotationWorkspace />);
  await user.upload(screen.getByLabelText(/add nest camera images/i), files);
  await user.click(screen.getByRole("button",{name:"Open two.jpg"}));
  await user.keyboard("i");
  fireEvent.change(screen.getByLabelText("Start time"), {target:{value:"2026-12-11 11:22:33"}});
  await user.click(screen.getByRole("button",{name:"Marked (1)"}));
  first.unmount();
  render(<AnnotationWorkspace />);
  expect(screen.getByText(/Frame 2 of 2/)).toBeInTheDocument();
  const input = screen.getByLabelText("Reselect previous files");
  await user.upload(input,files[0]);
  expect(screen.getByRole("alert")).toHaveTextContent("files differ");
  await user.upload(input, files);
  expect(screen.getByAltText("two.jpg")).toBeInTheDocument();
  expect(screen.getByLabelText("Start time")).toHaveValue("2026-12-11 11:22:33");
  expect(screen.getByRole("button",{name:"Marked (1)"})).toHaveAttribute("aria-pressed","true");
});

test("keyboard save skips the next reviewed frame without skipping the same filename on another camera", async () => {
  const user = userEvent.setup();
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit:"CAM-1", retrievalDate:"2026-11-11", reviewerName:"Reviewer",quality:"no_flash",
  }));
  const original = fetch;
  vi.stubGlobal("fetch",vi.fn(async (input,init) => {
    if (String(input).includes("/annotations?") && init?.method !== "POST") {
      return Response.json(["CAM-1","CAM-2"].map((camera_unit,i) => ({
        id:String(i),camera_location:"Point",camera_unit,retrieval_date:"2026-11-11",
        start_filename:(i+2)+".jpg",end_filename:(i+2)+".jpg",
      })));
    }
    return original(input,init);
  }));
  render(<AnnotationWorkspace/>);
  await user.upload(screen.getByLabelText(/add nest camera images/i),[1,2,3].map(n=>new File(["i"],n+".jpg",{type:"image/jpeg"})));
  await user.click(screen.getByLabelText("Save and next unreviewed"));
  await user.click(screen.getByRole("button",{name:"Single"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Save annotation"})).toBeEnabled());
  fireEvent.keyDown(screen.getByLabelText("Notes"),{key:"Enter",ctrlKey:true});
  expect(await screen.findByAltText("3.jpg")).toBeInTheDocument();
  await waitFor(()=>expect(within(screen.getByRole("table")).getByText("Synced")).toBeInTheDocument());
});

test("displays actionable workarounds when the Synology folder browser fails", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    if (String(input).startsWith("/api/synology/folders")) {
      return Response.json(
        {
          message: "The app could not connect to the Synology NAS before timing out.",
          workarounds: [
            "Paste the NAS folder path directly into Folder path and click Load NAS images.",
            "Use Add nest camera images or drag-and-drop.",
          ],
        },
        { status: 502 },
      );
    }
    return Response.json([]);
  }));
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await user.click(screen.getByRole("button", { name: "Browse folders" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("timing out");
  expect(screen.getByText(/Paste the NAS folder path directly/)).toBeInTheDocument();
  expect(screen.getByText(/Add nest camera images or drag-and-drop/)).toBeInTheDocument();
});

test("shows a loading progress indicator while importing a large local folder", async () => {
  render(<AnnotationWorkspace />);
  const files = Array.from({ length: 600 }, (_, i) =>
    new File(["i"], `101_RCNX${String(i + 1).padStart(4, "0")}.JPG`, { type: "image/jpeg" }),
  );
  fireEvent.change(screen.getByLabelText(/add nest camera images/i), { target: { files } });
  expect(screen.getByRole("progressbar", { name: "Import progress" })).toBeInTheDocument();
  expect(await screen.findByAltText("101_RCNX0001.JPG")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("progressbar", { name: "Import progress" })).not.toBeInTheDocument());
  expect(screen.getByText("Frame 1 of 600")).toBeInTheDocument();
});

test("refreshes annotations and resumes immediately after the highest-timestamped reviewed photo", async () => {
  const user = userEvent.setup();
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit: "CAM-1", retrievalDate: "2026-11-11", reviewerName: "Reviewer",
  }));
  const original = fetch;
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    if (String(input).includes("/annotations?") && init?.method !== "POST") {
      return Response.json([
        {
          id: "early",
          camera_location: "Point",
          camera_unit: "CAM-1",
          retrieval_date: "2026-11-11",
          start_filename: "101_RCNX0001.JPG",
          end_filename: "101_RCNX0001.JPG",
          sequence_end_time: "2026-11-11 08:00:00",
        },
        {
          id: "latest",
          camera_location: "Point",
          camera_unit: "CAM-1",
          retrieval_date: "2026-11-11",
          start_filename: "101_RCNX0003.JPG",
          end_filename: "101_RCNX0004.JPG",
          sequence_end_time: "2026-11-11 10:00:00",
        },
      ]);
    }
    return original(input, init);
  }));
  render(<AnnotationWorkspace />);
  const files = [1, 2, 3, 4, 5].map((n) => new File(["i"], `101_RCNX000${n}.JPG`, { type: "image/jpeg" }));
  await user.upload(screen.getByLabelText(/add nest camera images/i), files);
  await screen.findByAltText("101_RCNX0001.JPG");
  await user.click(screen.getByRole("button", { name: "Resume from latest reviewed photo" }));
  expect(await screen.findByAltText("101_RCNX0005.JPG")).toBeInTheDocument();
  expect(screen.getByText(/Resumed at frame 5/)).toBeInTheDocument();
});

test("keeps Unreviewed filter navigation anchored strictly within unreviewed frames", async () => {
  const user = userEvent.setup();
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit: "CAM-1", retrievalDate: "2026-11-11", reviewerName: "Reviewer", quality: "no_flash",
  }));
  const original = fetch;
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    if (String(input).includes("/annotations?") && init?.method !== "POST") {
      return Response.json([
        {
          id: "reviewed-2",
          camera_location: "Point",
          camera_unit: "CAM-1",
          retrieval_date: "2026-11-11",
          start_filename: "f2.jpg",
          end_filename: "f2.jpg",
        },
      ]);
    }
    return original(input, init);
  }));
  render(<AnnotationWorkspace />);
  await user.upload(
    screen.getByLabelText(/add nest camera images/i),
    ["f1.jpg", "f2.jpg", "f3.jpg", "f4.jpg"].map((name) => new File(["i"], name, { type: "image/jpeg" })),
  );
  await screen.findByAltText("f1.jpg");
  await waitFor(() => expect(screen.getByRole("button", { name: "Unreviewed (3)" })).toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: "Unreviewed (3)" }));
  await user.click(screen.getByRole("button", { name: "Next image" }));
  expect(await screen.findByAltText("f3.jpg")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Single" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Save annotation" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Save annotation" }));
  expect(await screen.findByAltText("f4.jpg")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Unreviewed (2)" })).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", { name: "Previous image" }));
  expect(await screen.findByAltText("f1.jpg")).toBeInTheDocument();
});

test("pops out the viewer into a separate window, handles blocked popups, and docks back", async () => {
  const user = userEvent.setup();
  const originalOpen = window.open;
  const openSpy = vi.fn().mockReturnValue(null);
  window.open = openSpy;
  try {
    render(<AnnotationWorkspace />);
    await user.upload(screen.getByLabelText(/add nest camera images/i), [new File(["i"], "pop.jpg", { type: "image/jpeg" })]);
    await screen.findByAltText("pop.jpg");

    await user.click(screen.getByRole("button", { name: "Pop out image viewer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/blocked/i);

    const popupDoc = document.implementation.createHTMLDocument("popup");
    let isClosed = false;
    const closeMock = vi.fn(() => { isClosed = true; });
    const popupMock = {
      document: popupDoc,
      get closed() { return isClosed; },
      focus: vi.fn(),
      close: closeMock,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as Window;
    openSpy.mockReturnValue(popupMock);

    await user.click(screen.getByRole("button", { name: "Pop out image viewer" }));
    expect(await screen.findByText("Viewer is popped out")).toBeInTheDocument();
    expect(popupDoc.querySelector('img[alt="pop.jpg"]')).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Dock back" }));
    expect(await screen.findByAltText("pop.jpg")).toBeInTheDocument();
    expect(closeMock).toHaveBeenCalled();
  } finally {
    window.open = originalOpen;
  }
});

test("filters templates by target species, keeps Good/Bad Placement toggles across saves, and defaults Banded to no", async () => {
  const db: Record<string, any[]> = {
    cameras: [{ id: "c1", name: "CAM-1" }],
    site_locations: [{ id: "l1", name: "Site-A" }],
    species: [
      { id: "s1", species_code: "HAPE", common_name: "hawaiian_petrel", scientific_name: "", category: "seabird" },
      { id: "s2", species_code: "NESH", common_name: "newells_shearwater", scientific_name: "", category: "seabird" },
    ],
    behaviors: [{ id: "b1", name: "sight" }],
    age: [{ id: "a1", code: "AHY", age: "after_hatch_year" }],
    banded: [{ id: "bd1", banded: "no", notes: "" }, { id: "bd2", banded: "yes", notes: "" }],
    templates: [
      { id: "t1", label: "HAPE - AHY - sight (banded: no)", species: "HAPE", age: "AHY", behavior: "sight", banded: "no" },
      { id: "t2", label: "NESH - AHY - sight (banded: no)", species: "NESH", age: "AHY", behavior: "sight", banded: "no" },
    ],
  };
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    const url = String(input);
    if (init?.method === "POST" && url.includes("/rest/v1/annotations")) return Response.json([], { status: 201 });
    const table = url.match(/\/rest\/v1\/([^?]+)/)?.[1];
    return table && db[table] ? Response.json(db[table]) : originalFetch(input, init);
  }));

  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await screen.findByRole("option", { name: "HAPE · AHY · Sight" });
  await user.click(screen.getByRole("button", { name: /^Observation/ }));

  expect(screen.getByLabelText("Banded")).toHaveValue("no");
  await user.selectOptions(screen.getByLabelText("Target species"), "HAPE");
  expect(within(screen.getByLabelText("Template")).getAllByRole("option")).toHaveLength(2);
  expect(screen.getByRole("option", { name: "AHY · Sight" })).toHaveValue("HAPE - AHY - sight (banded: no)");
  expect(screen.queryByLabelText("Species")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Target species")).toHaveValue("HAPE");

  await user.upload(screen.getByLabelText(/add nest camera images/i), [new File(["i"], "p1.jpg", { type: "image/jpeg" })]);
  await user.selectOptions(screen.getByLabelText("Camera Location"), "Site-A");
  await user.selectOptions(screen.getByLabelText("Camera Unit"), "CAM-1");
  await user.type(screen.getByLabelText("Reviewer"), "Reviewer");
  const goodBtn = screen.getByRole("button", { name: "Good Placement" });
  await user.click(goodBtn);
  expect(goodBtn).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", { name: "Single" }));
  expect(screen.getByRole("button", { name: "Save annotation" })).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("Behavior"), "sight");
  await user.click(screen.getByRole("button", { name: "Save annotation" }));
  expect(screen.getByRole("button", { name: "Good Placement" })).toHaveAttribute("aria-pressed", "true");
  expect(await within(screen.getByRole("table")).findByText("HAPE")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Bad Placement" }));
  expect(goodBtn).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Bad Placement" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByLabelText("Quality")).toBeNull();
});

describe("No activity", () => {
  const batch = { camera_location: "Point", camera_unit: "CAM-1", retrieval_date: "2026-11-11" };
  const storageKey = "seabird-nestcam-annotations-v1";
  const saved = () => JSON.parse(localStorage.getItem(storageKey) ?? "[]");

  async function setup(legacy = false) {
    localStorage.setItem(
      "seabird-nestcam-draft-v1",
      JSON.stringify({
        cameraLocation: "Point",
        cameraUnit: "CAM-1",
        retrievalDate: "2026-11-11",
        reviewerName: "Reviewer",
        species: "HAPE",
        behavior: "sight",
        age: "AHY",
        banded: "yes",
        quality: "good_placement",
        notes: "  West camera  ",
      }),
    );
    localStorage.setItem("nest-zone", "UTC");
    const posted: Record<string, string>[] = [];
    const deleted: string[] = [];
    const decisions: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input, init) => {
        const url = String(input);
        if (url.includes("/annotations?")) {
          if (init?.method === "POST") posted.push(...JSON.parse(String(init.body)));
          if (init?.method === "DELETE") deleted.push(new URL(url).searchParams.get("id")!);
          if (init?.method === "GET") return Response.json(posted.filter((row) => !deleted.includes("eq." + row.id)));
        }
        if (url.includes("/review_decisions")) {
          if (init?.method === "POST" || init?.method === "DELETE") decisions.push(init.method);
          if (legacy)
            return Response.json([
              {
                ...batch,
                id: "legacy",
                reviewer_name: "Reviewer",
                created_at: "2026-11-10",
                start_filename: "2.jpg",
                end_filename: "2.jpg",
              },
            ]);
        }
        return Response.json([]);
      }),
    );
    const user = userEvent.setup();
    render(
      <ReviewProgressProvider>
        <AnnotationWorkspace />
      </ReviewProgressProvider>,
    );
    const files = [0, 5, 6].map(
      (minute, index) =>
        new File(["x"], index + 1 + ".jpg", { type: "image/jpeg", lastModified: Date.UTC(2026, 10, 10, 14, minute) }),
    );
    await user.upload(screen.getByLabelText(/add nest camera images/i), files);
    const button = screen.getByRole("button", { name: "No activity" });
    await waitFor(() => expect(button).toBeEnabled());
    return { user, posted, deleted, decisions, button };
  }

  test("saves one marked Empty sequence across a long gap and undoes only that synced annotation", async () => {
    const { user, button, posted, deleted, decisions } = await setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await user.keyboard("s{ArrowRight}e{ArrowRight}");
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(confirm).toHaveBeenCalledOnce();
    expect(saved()).toHaveLength(1);
    await screen.findByText("Synced to Supabase.");
    expect(posted).toEqual([
      expect.objectContaining({
        ...batch,
        start_filename: "1.jpg",
        end_filename: "2.jpg",
        is_single_image: "false",
        sequence_start_time: "2026-11-10 14:00:00",
        sequence_end_time: "2026-11-10 14:05:00",
        category: "empty",
        species: "EMPT",
        age: "",
        banded: "",
        behavior: "",
        reviewer_name: "Reviewer",
        quality: "good_placement",
        notes: "West camera",
      }),
    ]);
    expect(within(screen.getByRole("table")).getByText(/^Empty/)).toBeVisible();
    expect(screen.getByText("Bulk tag empty (1)")).toBeEnabled();
    expect(screen.getByAltText("3.jpg")).toBeVisible();
    expect(screen.queryByText("Undo bulk empty")).toBeNull();
    await user.click(screen.getByText("Undo no activity"));
    await waitFor(() => expect(deleted).toEqual(["eq." + posted[0].id]));
    expect(screen.getByText("Bulk tag empty (3)")).toBeEnabled();
    expect(saved()).toHaveLength(0);
    expect(decisions).toEqual([]);
  });

  test("saves the unmarked current photo offline, advances and supports undo without network writes", async () => {
    const { user, button, posted, decisions, deleted } = await setup();
    fireEvent(window, new Event("offline"));
    await user.click(screen.getByText("Unreviewed (3)"));
    await user.click(button);
    expect(saved()).toEqual([
      expect.objectContaining({
        "Start Filename": "1.jpg",
        "End Filename": "1.jpg",
        "Is Single Image": "true",
        "Sequence Start Time": "2026-11-10 14:00:00",
        "Sequence End Time": "2026-11-10 14:00:00",
        Species: "EMPT",
        syncState: "pending",
      }),
    ]);
    expect(screen.getByAltText("2.jpg")).toBeVisible();
    expect(screen.getByText("Unreviewed (2)")).toBeVisible();
    await user.click(screen.getByText("Undo no activity"));
    expect(screen.getByText("Unreviewed (3)")).toBeVisible();
    expect(saved()).toHaveLength(0);
    expect([...posted, ...decisions, ...deleted]).toEqual([]);
  });

  test("keeps the marked range intact if confirmation is cancelled or storage is full", async () => {
    const { user, button, posted } = await setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    await user.keyboard("s{ArrowRight}e");
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(saved()).toHaveLength(0);
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });
    await user.click(button);
    expect(screen.getByText(/could not save the empty annotation/i)).toBeVisible();
    expect(posted).toHaveLength(0);
    expect(screen.getByText("Unreviewed (3)")).toBeVisible();
    expect(screen.getByAltText("2.jpg")).toBeVisible();
    await user.click(button);
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(saved()).toMatchObject([{ "Start Filename": "1.jpg", "End Filename": "2.jpg" }]);
  });

  test("keeps manual undo separate from subsequent bulk tagging", async () => {
    const { user, button, deleted, posted } = await setup();
    await user.click(button);
    await screen.findByText("Synced to Supabase.");
    await user.click(screen.getByText("Bulk tag empty (2)"));
    await user.click(await screen.findByText("Tag 1 sequence (2 frames)"));
    await screen.findByText("Synced to Supabase.");
    expect(posted).toHaveLength(2);
    await user.click(screen.getByText("Undo no activity"));
    await waitFor(() => expect(deleted).toEqual(["eq." + posted[0].id]));
    expect(saved()).toMatchObject([{ id: posted[1].id }]);
    expect(screen.queryByText("Undo no activity")).toBeNull();
    await user.click(screen.getByText("Undo bulk empty"));
    await waitFor(() => expect(deleted).toEqual(["eq." + posted[0].id, "eq." + posted[1].id]));
    expect(screen.getByText("Unreviewed (3)")).toBeVisible();
  });

  test("protects older review decisions from overlap and still allows undoing them", async () => {
    const { user, button, decisions } = await setup(true);
    await user.keyboard("s{ArrowRight}{ArrowRight}e");
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(screen.getByText(/range includes reviewed frames/)).toBeVisible();
    expect(saved()).toHaveLength(0);
    await user.click(screen.getByText("Undo no activity"));
    await waitFor(() => expect(decisions).toEqual(["DELETE"]));
  });
});

test("bulk-tags remaining unreviewed photos as Empty sequences with time-gap grouping and supports undo", async () => {
  const user = userEvent.setup();
  const base = Date.UTC(2026, 8, 1, 10, 0, 0);
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit: "CAM-1", retrievalDate: "2026-11-11", reviewerName: "Reviewer",
  }));
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    const url = String(input);
    if (String(input).includes("/annotations?") && init?.method !== "POST") {
      return Response.json([
        {
          id: "bird-1",
          camera_location: "Point",
          camera_unit: "CAM-1",
          retrieval_date: "2026-11-11",
          start_filename: "e3.jpg",
          end_filename: "e3.jpg",
        },
      ]);
    }
    if (init?.method === "POST" && url.includes("/rest/v1/annotations")) return Response.json([], { status: 201 });
    return originalFetch(input, init);
  }));
  render(<AnnotationWorkspace />);
  const files = [
    new File(["1"], "e1.jpg", { type: "image/jpeg", lastModified: base }),
    new File(["2"], "e2.jpg", { type: "image/jpeg", lastModified: base + 60_000 }),
    new File(["3"], "e3.jpg", { type: "image/jpeg", lastModified: base + 120_000 }),
    new File(["4"], "e4.jpg", { type: "image/jpeg", lastModified: base + 180_000 }),
    new File(["5"], "e5.jpg", { type: "image/jpeg", lastModified: base + 8 * 60_000 }),
  ];
  await user.upload(screen.getByLabelText(/add nest camera images/i), files);
  await waitFor(() => expect(screen.getByRole("button", { name: "Bulk tag empty (4)" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Bulk tag empty (4)" }));
  expect(await screen.findByText(/3 Empty sequences/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Tag 3 sequences (4 frames)" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Bulk tag empty (0)" })).toBeDisabled());
  expect(within(screen.getByRole("table")).getAllByText("Empty")).toHaveLength(3);
  expect(screen.getByRole("button", { name: "Undo bulk empty" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Undo bulk empty" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Bulk tag empty (4)" })).toBeEnabled());
});

test("keeps direct jumps and live coverage changes inside Unreviewed and clears the viewer when done", async () => {
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit: "CAM-1", retrievalDate: "2026-11-11", reviewerName: "Reviewer",
  }));
  const marker = {
    id: "bird", camera_location: "Point", camera_unit: "CAM-1", retrieval_date: "2026-11-11",
    start_filename: "2.jpg", end_filename: "2.jpg",
  };
  vi.stubGlobal("fetch", vi.fn(async input => Response.json(String(input).includes("/annotations?") ? [marker] : [])));
  render(<AnnotationWorkspace />);
  fireEvent.change(screen.getByLabelText(/add nest camera images/i), {
    target: { files: ["1.jpg", "2.jpg", "3.jpg"].map(name => new File(["i"], name, { type: "image/jpeg" })) },
  });
  fireEvent.click(await screen.findByText("Unreviewed (2)"));
  fireEvent.change(screen.getByLabelText("Jump to frame"), { target: { value: "2" } });
  fireEvent.click(screen.getByText("Go"));
  expect(await screen.findByAltText("3.jpg")).toBeInTheDocument();
  marker.end_filename = "3.jpg";
  act(() => realtime.emit("annotations"));
  expect(await screen.findByAltText("1.jpg")).toBeInTheDocument();
  marker.start_filename = "1.jpg";
  act(() => realtime.emit("annotations"));
  await screen.findByText("Unreviewed (0)");
  expect(screen.queryByAltText("1.jpg")).not.toBeInTheDocument();
  expect(screen.getByText("Single")).toBeDisabled();
  fireEvent.click(screen.getByText("All (3)"));
  expect(await screen.findByAltText("1.jpg")).toBeInTheDocument();
});

test("undo removes the entire bulk operation even after sync prunes old session rows", async () => {
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit: "CAM-1", retrievalDate: "2026-11-11", reviewerName: "Reviewer", banded: "yes",
  }));
  const deleted = new Set<string>();
  const posted: {id:string; banded:string}[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    if (String(input).includes("/annotations?")) {
      if (init?.method === "POST") posted.push(...JSON.parse(String(init.body)));
      if (init?.method === "DELETE") {
        const ids = new URL(String(input)).searchParams.get("id")!.replace(/^in\.\(|^eq\.|\)$/g, "");
        ids.split(",").forEach(id => deleted.add(id));
      }
    }
    return Response.json([]);
  }));
  render(<AnnotationWorkspace />);
  const files = Array.from({length: 55}, (_, i) => new File(["i"], String(i).padStart(3,"0")+".jpg", {
    type: "image/jpeg", lastModified: Date.UTC(2026,1,1) + i * 180000,
  }));
  fireEvent.change(screen.getByLabelText(/add nest camera images/i), { target: { files } });
  await waitFor(() => expect(screen.getByText("Bulk tag empty (55)")).toBeEnabled());
  fireEvent.click(screen.getByText("Bulk tag empty (55)"));
  fireEvent.click(await screen.findByText("Tag 55 sequences (55 frames)"));
  await screen.findByText("Synced to Supabase.");
  fireEvent.click(screen.getByText("Undo bulk empty"));
  await screen.findByText("Deleted from Supabase.");
  expect(deleted.size).toBe(55);
  expect(posted.every(item => deleted.has(item.id))).toBe(true);
  expect(posted.every(item => !item.banded)).toBe(true);
  expect(screen.getByText("Bulk tag empty (55)")).toBeInTheDocument();
});

test("waits for the next NAS page when resuming and does not allow partial bulk tagging", async () => {
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit: "CAM-1", retrievalDate: "2026-11-11", reviewerName: "Reviewer",
  }));
  let finishPage!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finishPage = resolve; });
  const page = (nums: number[], nextOffset: number | null) => Response.json({
    configured: true, total: 5, nextOffset,
    images: nums.map(n => ({ name: n+".jpg", path: "/cam/"+n+".jpg", url: "/image/"+n, size: 10 })),
  });
  vi.stubGlobal("fetch", vi.fn(async input => {
    const url = String(input);
    if (url.includes("/annotations?")) return Response.json([{
      id: "bird", camera_location: "Point", camera_unit: "CAM-1", retrieval_date: "2026-11-11",
      start_filename: "2.jpg", end_filename: "4.jpg", sequence_end_time: "2026-10-02 11:00:00",
    }]);
    if (url.startsWith("/api/synology/list")) return url.includes("offset=3") ? pending : page([1,2,3], 3);
    return Response.json([]);
  }));
  render(<AnnotationWorkspace />);
  fireEvent.click(screen.getByText("Load NAS images"));
  await screen.findByAltText("1.jpg");
  expect(await screen.findByText("Bulk tag empty (2)")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Resume from latest reviewed photo"));
  await screen.findByText("Waiting for frames…");
  finishPage(page([4,5], null));
  await screen.findByAltText("5.jpg");
  expect(screen.getByText("Bulk tag empty (2)")).toBeEnabled();
});

test.each(["annotations", "review_decisions"])("rechecks %s before confirming Empty sequences", async table => {
  localStorage.setItem("seabird-nestcam-draft-v1", JSON.stringify({
    cameraLocation: "Point", cameraUnit: "CAM-1", retrievalDate: "2026-11-11", reviewerName: "Reviewer",
  }));
  let changed = false;
  const posted = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    if (init?.method === "POST") posted();
    if (changed && String(input).includes(`/${table}?`)) return Response.json([{
      id: "bird", camera_location: "Point", camera_unit: "CAM-1", retrieval_date: "2026-11-11",
      start_filename: "2.jpg", end_filename: "2.jpg",
    }]);
    return Response.json([]);
  }));
  render(<ReviewProgressProvider><AnnotationWorkspace /></ReviewProgressProvider>);
  fireEvent.change(screen.getByLabelText(/add nest camera images/i), {
    target: { files: ["1.jpg","2.jpg","3.jpg"].map(name => new File(["i"], name, {type:"image/jpeg"})) },
  });
  await waitFor(() => expect(screen.getByText("Bulk tag empty (3)")).toBeEnabled());
  fireEvent.click(screen.getByText("Bulk tag empty (3)"));
  changed = true;
  fireEvent.click(await screen.findByText("Tag 1 sequence (3 frames)"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Reviews changed");
  expect(screen.getByText("Tag 2 sequences (2 frames)")).toBeEnabled();
  expect(posted).not.toHaveBeenCalled();
});

test("only reveals issue choices for Bad Placement and restores just one quality value", async () => {
  vi.stubGlobal("fetch", vi.fn(async input => Response.json(String(input).includes("/quality?")
    ? ["constant_trigger","no_flash","malfunction"].map(quality => ({quality})) : [])));
  const user = userEvent.setup();
  const view = render(<AnnotationWorkspace />);
  expect(screen.queryByLabelText("Quality")).toBeNull();
  expect(screen.queryByText("No Flash")).toBeNull();
  const good = screen.getByText("Good Placement");
  const bad = screen.getByText("Bad Placement");
  await user.click(good);
  expect(screen.queryByText("Constant Trigger")).toBeNull();
  await user.click(bad);
  await user.click(await screen.findByText("Constant Trigger"));
  expect(bad).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Constant Trigger")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByText("No Flash"));
  expect(screen.getByText("Constant Trigger")).toHaveAttribute("aria-pressed", "false");
  const quality = () => JSON.parse(localStorage.getItem("seabird-nestcam-draft-v1")!).quality;
  expect(quality()).toBe("no_flash");
  view.unmount();
  render(<AnnotationWorkspace />);
  expect(await screen.findByText("No Flash")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByText("No Flash"));
  expect(quality()).toBe("bad_placement");
  await user.click(screen.getByText("Malfunction"));
  await user.click(screen.getByText("Good Placement"));
  expect(screen.queryByText("Malfunction")).toBeNull();
  expect(quality()).toBe("good_placement");
  await user.click(screen.getByText("Good Placement"));
  expect(quality()).toBe("");
});

describe("compact annotation sidebar", () => {
  const hape = "HAPE - AHY - sight (banded: no)";
  const nesh = "NESH - HY - ground_call (banded: yes)";

  beforeEach(() => {
    localStorage.setItem(
      "seabird-nestcam-draft-v1",
      JSON.stringify({
        cameraLocation: "Point",
        cameraUnit: "CAM-1",
        retrievalDate: "2026-11-11",
        reviewerName: "Reviewer",
      }),
    );
    const tables = {
      species: ["HAPE", "NESH"].map((species_code) => ({
        species_code,
        common_name: species_code,
        category: "seabird",
      })),
      templates: [
        { id: "a", label: hape, species: "HAPE", age: "AHY", behavior: "sight", banded: "no" },
        { id: "b", label: nesh, species: "NESH", age: "HY", behavior: "ground_call", banded: "yes" },
        { id: "c", label: "Pair at entrance", species: "HAPE", age: "AHY", behavior: "pair", banded: "no" },
      ],
      banded: [{ banded: "yes" }, { banded: "no" }],
      age: [
        { code: "AHY", age: "after_hatch_year" },
        { code: "HY", age: "hatch_year" },
      ],
      behaviors: [{ name: "sight" }, { name: "pair" }, { name: "ground_call" }],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input) => {
        const table = String(input).match(/\/rest\/v1\/([^?]+)/)?.[1] as keyof typeof tables;
        return Response.json(tables[table] ?? []);
      }),
    );
  });

  test("keeps changes inside collapsed sections and remembers layout choices independently of the draft", async () => {
    const user = userEvent.setup();
    const first = render(<AnnotationWorkspace />);
    await screen.findByRole("option", { name: "Pair at entrance" });
    for (const title of ["Session", "Observation", "Timestamps", "Notes"]) {
      expect(screen.getByRole("button", { name: new RegExp("^" + title) })).toHaveAttribute("aria-expanded", "false");
    }
    await user.click(screen.getByRole("button", { name: /^Notes/ }));
    await user.type(screen.getByLabelText("Notes"), "Left leg");
    await user.click(screen.getByRole("button", { name: /^Notes/ }));
    expect(screen.getByRole("button", { name: /^Notes/ })).toHaveTextContent("Left leg");
    await user.click(screen.getByRole("button", { name: "Sidebar settings" }));
    await user.click(screen.getByRole("checkbox", { name: "Notes" }));
    await user.click(screen.getByRole("checkbox", { name: "Short template names" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Sidebar settings" })).toHaveFocus();
    first.unmount();
    render(<AnnotationWorkspace />);
    expect(await screen.findByRole("option", { name: hape })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("Left leg");
    await user.click(screen.getByRole("button", { name: "Sidebar settings" }));
    await user.click(screen.getByRole("button", { name: "Expanded" }));
    expect(screen.getByRole("combobox", { name: "Behavior" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Compact" }));
    expect(screen.queryByRole("textbox", { name: "Notes" })).toBeNull();
    expect(screen.getByRole("option", { name: "HAPE · AHY · Sight" })).toHaveValue(hape);
  });

  test("opens a missing field directly and keeps hidden selections visible as summaries", async () => {
    const user = userEvent.setup();
    render(<AnnotationWorkspace />);
    await screen.findByRole("option", { name: "Pair at entrance" });
    await user.selectOptions(screen.getByLabelText("Target species"), "HAPE");
    await user.click(screen.getByRole("button", { name: "Missing Behavior" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Behavior" })).toHaveFocus());
    await user.click(screen.getByText("Good Placement"));
    await user.selectOptions(screen.getByLabelText("Template"), hape);
    await user.click(screen.getByRole("button", { name: "Pin template" }));
    await user.click(screen.getByRole("button", { name: "Sidebar settings" }));
    for (const name of ["Target species", "Data quality", "Recent templates"]) {
      await user.click(screen.getByRole("checkbox", { name }));
    }
    expect(screen.queryByRole("group", { name: "Recent templates" })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Pinned templates" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("group", { name: "Recent templates" })).toHaveTextContent("AHY · Sight");
    expect(screen.queryByRole("group", { name: "Pinned templates" })).toBeNull();
    expect(screen.getByRole("button", { name: "Data quality Good Placement" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Target species HAPE" }));
    expect(screen.getByLabelText("Target species")).toHaveValue("HAPE");
  });

  test("pins, restores, applies and unpins favorites for the selected species only", async () => {
    const user = userEvent.setup();
    const first = render(<AnnotationWorkspace />);
    await screen.findByRole("option", { name: "Pair at entrance" });
    const target = () => screen.getByLabelText("Target species");
    const pins = () => within(screen.getByRole("group", { name: "Pinned templates" }));
    await user.selectOptions(target(), "HAPE");
    expect(screen.getByRole("option", { name: "AHY · Sight" })).toHaveValue(hape);
    await user.selectOptions(screen.getByLabelText("Template"), hape);
    await user.click(screen.getByRole("button", { name: "Pin template" }));
    expect(pins().getByRole("button", { name: "AHY · Sight" })).toBeVisible();
    await user.selectOptions(target(), "NESH");
    expect(screen.queryByRole("group", { name: "Pinned templates" })).toBeNull();
    await user.selectOptions(screen.getByLabelText("Template"), nesh);
    await user.click(screen.getByRole("button", { name: "Pin template" }));
    expect(pins().getByRole("button", { name: "HY · Ground call · Banded" })).toBeVisible();
    first.unmount();
    render(<AnnotationWorkspace />);
    await screen.findByRole("group", { name: "Pinned templates" });
    await user.selectOptions(target(), "HAPE");
    expect(pins().getAllByRole("button")).toHaveLength(1);
    await user.click(pins().getByRole("button", { name: "AHY · Sight" }));
    expect(screen.getByLabelText("Template")).toHaveValue(hape);
    expect(screen.getByRole("button", { name: /^Observation/ })).toHaveTextContent("Sight");
    await user.click(screen.getByRole("button", { name: /^Observation/ }));
    await user.selectOptions(screen.getByLabelText("Banded"), "yes");
    expect(screen.getByLabelText("Template")).toHaveValue("");
    await user.click(pins().getByRole("button", { name: "AHY · Sight" }));
    expect(screen.getByLabelText("Banded")).toHaveValue("no");
    await user.click(screen.getByRole("button", { name: "Unpin template" }));
    expect(screen.queryByRole("group", { name: "Pinned templates" })).toBeNull();
    await user.selectOptions(target(), "");
    expect(pins().getByRole("button", { name: "NESH · HY · Ground call · Banded" })).toBeVisible();
  });
});

test("keeps loaded batch reviews when going offline without firing a failing fetch", async () => {
  localStorage.setItem(
    "seabird-nestcam-draft-v1",
    JSON.stringify({
      cameraLocation: "Point",
      cameraUnit: "CAM-1",
      retrievalDate: "2026-11-11",
      reviewerName: "Reviewer",
    }),
  );
  let annotationGets = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input) => {
      const url = String(input);
      if (url.includes("/rest/v1/annotations")) {
        annotationGets++;
        return Response.json([
          {
            id: "a1",
            camera_location: "Point",
            camera_unit: "CAM-1",
            retrieval_date: "2026-11-11",
            start_filename: "1.jpg",
            end_filename: "1.jpg",
            created_at: "2026-11-11T00:00:00Z",
          },
        ]);
      }
      return Response.json([]);
    }),
  );

  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await user.upload(screen.getByLabelText(/add nest camera images/i), [
    new File(["a"], "1.jpg", { type: "image/jpeg" }),
    new File(["b"], "2.jpg", { type: "image/jpeg" }),
  ]);
  await screen.findByText("1 reviewed");
  const getsBeforeOffline = annotationGets;

  act(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    window.dispatchEvent(new Event("offline"));
  });

  expect(annotationGets).toBe(getsBeforeOffline);
  expect(screen.queryByText(/Could not verify saved annotations/i)).not.toBeInTheDocument();
  expect(screen.getByText("1 reviewed")).toBeInTheDocument();

  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
});

test("rejects non-image uploads without clearing already loaded images", async () => {
  const user = userEvent.setup();
  render(<AnnotationWorkspace />);
  await user.upload(screen.getByLabelText(/add nest camera images/i), [
    new File(["img"], "kept.jpg", { type: "image/jpeg" }),
  ]);
  await screen.findByAltText("kept.jpg");

  const collapsed = screen.getByLabelText("Image source summary");
  const badFile = new File(["text"], "notes.txt", { type: "text/plain" });
  fireEvent.drop(collapsed, { dataTransfer: { files: [badFile] } });

  expect(await screen.findByText(/No supported image files found/i)).toBeInTheDocument();
  expect(screen.getByAltText("kept.jpg")).toBeInTheDocument();
});

test("uses semantic active classes and aria-pressed in popout viewer and detects cross-realm typing targets", async () => {
  const user = userEvent.setup();
  const originalOpen = window.open;
  const popupDoc = document.implementation.createHTMLDocument("popup");
  const popupInput = popupDoc.createElement("input");
  expect(isTypingTarget(popupInput)).toBe(true);

  const popupMock = {
    document: popupDoc,
    closed: false,
    focus: vi.fn(),
    close: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as Window;
  window.open = vi.fn().mockReturnValue(popupMock);

  try {
    render(<AnnotationWorkspace />);
    await user.upload(screen.getByLabelText(/add nest camera images/i), [
      new File(["i"], "pop-mark.jpg", { type: "image/jpeg" }),
    ]);
    await screen.findByAltText("pop-mark.jpg");

    await user.click(screen.getByRole("button", { name: "Pop out image viewer" }));
    await screen.findByText("Viewer is popped out");

    const getPopupButton = (label: string) => {
      const btn = Array.from(popupDoc.body.querySelectorAll("button")).find(
        (el) => el.textContent?.trim() === label,
      );
      expect(btn).toBeDefined();
      return btn as HTMLButtonElement;
    };

    const popStart = getPopupButton("Start");
    act(() => popStart.click());
    expect(Array.from(popStart.classList)).toEqual(expect.arrayContaining(["active", "start"]));
    expect(popStart.getAttribute("aria-pressed")).toBe("true");

    const popEnd = getPopupButton("End");
    act(() => popEnd.click());
    expect(Array.from(popEnd.classList)).toEqual(expect.arrayContaining(["active", "end"]));
    expect(popEnd.getAttribute("aria-pressed")).toBe("true");

    const popSingle = getPopupButton("Single");
    act(() => popSingle.click());
    expect(Array.from(popSingle.classList)).toEqual(expect.arrayContaining(["active", "single"]));
    expect(popSingle.getAttribute("aria-pressed")).toBe("true");
  } finally {
    window.open = originalOpen;
  }
});
