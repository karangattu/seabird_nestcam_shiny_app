import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ManagementDashboard } from "./ManagementDashboard";

import { realtime } from "@/test/realtime";

vi.mock("@/lib/supabase", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/supabase")>();
  const { mockRealtime } = await import("@/test/realtime");
  return { ...original, supabase: mockRealtime(original.supabase) };
});
beforeEach(() => realtime.reset());

describe("ManagementDashboard", () => {
  test("announces database errors without a text symbol before the message", async () => {
    const originalFetch = globalThis.fetch;
    const fetchWithAuditError: typeof fetch = (input, init) =>
      String(input).includes("/rest/v1/audit_logs")
        ? Promise.resolve(Response.json({ message: "Activity log is unavailable." }, { status: 403 }))
        : originalFetch(input, init);
    vi.stubGlobal("fetch", fetchWithAuditError);

    render(<ManagementDashboard onBack={() => {}} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/^Activity log is unavailable\.$/);
  });

  test("supports inline edit and delete on camera units", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);

    const requests: Array<{ method: string; url: string; body?: any }> = [];
    let cameras = [{ id: "cam-1", name: "KDOFAW015" }];
    const originalFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        const urlStr = String(url);
        if (urlStr.includes("/rest/v1/cameras")) {
          if (init?.method === "PATCH") {
            const body = JSON.parse(String(init.body));
            requests.push({ method: "PATCH", url: urlStr, body });
            cameras = [{ id: "cam-1", name: body.name }];
            return Response.json(cameras);
          }
          if (init?.method === "DELETE") {
            requests.push({ method: "DELETE", url: urlStr });
            cameras = [];
            return Response.json([]);
          }
          return Response.json(cameras);
        }
        return originalFetch(url, init);
      }),
    );

    render(<ManagementDashboard onBack={() => {}} />);
    const camerasCard = (await screen.findByRole("heading", { name: /Active Camera Units/i })).closest(".admin-card") as HTMLElement;

    await user.click(within(camerasCard).getByRole("button", { name: "Edit" }));
    const editInput = within(camerasCard).getByLabelText("Edit Camera Unit");
    await user.clear(editInput);
    await user.type(editInput, "KDOFAW099");
    await user.click(within(camerasCard).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(requests.some((r) => r.method === "PATCH" && r.body.name === "KDOFAW099")).toBe(true);
    });
    await within(camerasCard).findByText("KDOFAW099");

    await user.click(within(camerasCard).getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(requests.some((r) => r.method === "DELETE" && r.url.includes("id=eq.cam-1"))).toBe(true);
    });
  });

  test("supports adding, editing, and deleting species (with custom category), behaviors, age, banded, and quality", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);

    const mutations: Array<{ method: string; url: string; body?: any }> = [];
    const db: Record<string, any[]> = {
      species: [{ id: "sp-1", species_code: "NESH", common_name: "newells_shearwater", scientific_name: "puffinus_newelli", category: "seabird" }],
      behaviors: [{ id: "bh-1", name: "sight" }],
      age: [{ id: "ag-1", code: "AHY", age: "after_hatch_year" }],
      banded: [{ id: "bd-1", banded: "yes", notes: "classify right or left" }],
      quality: [{ id: "ql-1", quality: "start_good" }],
    };

    const originalFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        const urlStr = String(url);
        const match = urlStr.match(/\/rest\/v1\/([^?]+)/);
        const table = match?.[1];
        if (table && db[table]) {
          if (init?.method === "POST" || init?.method === "PATCH" || init?.method === "DELETE") {
            const body = init.body ? JSON.parse(String(init.body)) : undefined;
            mutations.push({ method: init.method, url: urlStr, body });
            if (init.method === "POST") db[table].push({ id: `${table}-new`, ...body });
            if (init.method === "PATCH") db[table][0] = { ...db[table][0], ...body };
            if (init.method === "DELETE") db[table] = [];
            return Response.json(db[table], { status: init.method === "POST" ? 201 : 200 });
          }
          return Response.json(db[table]);
        }
        return originalFetch(url, init);
      }),
    );

    render(<ManagementDashboard onBack={() => {}} />);
    await user.click(screen.getByText(/Species, Behaviors & Attributes/i));

    const addSpeciesCard = (await screen.findByRole("heading", { name: "Add Species" })).closest(".admin-card") as HTMLElement;
    await user.type(within(addSpeciesCard).getByLabelText("Species Code"), "MYSF");
    await user.type(within(addSpeciesCard).getByLabelText("Common Name"), "mystery_finch");
    const catInput = within(addSpeciesCard).getByLabelText("Category");
    await user.clear(catInput);
    await user.type(catInput, "land_bird");
    await user.click(within(addSpeciesCard).getByRole("button", { name: "Add Species" }));

    await waitFor(() => {
      expect(mutations.some((m) => m.method === "POST" && m.url.includes("/species") && m.body.category === "land_bird")).toBe(true);
    });

    const behaviorCard = screen.getByRole("heading", { name: /Configured Behaviors/i }).closest(".admin-card") as HTMLElement;
    await user.click(within(behaviorCard).getByRole("button", { name: "Edit" }));
    const behInput = within(behaviorCard).getByLabelText("Edit Behavior");
    await user.clear(behInput);
    await user.type(behInput, "foraging");
    await user.click(within(behaviorCard).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(mutations.some((m) => m.method === "PATCH" && m.url.includes("/behaviors") && m.body.name === "foraging")).toBe(true);
    });

    const ageCard = screen.getByRole("heading", { name: /Age Codes/i }).closest(".admin-card") as HTMLElement;
    await user.click(within(ageCard).getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(mutations.some((m) => m.method === "DELETE" && m.url.includes("/age"))).toBe(true);
    });

    const bandedCard = screen.getByRole("heading", { name: /Banded Options/i }).closest(".admin-card") as HTMLElement;
    await user.click(within(bandedCard).getByRole("button", { name: "Edit" }));
    const bandedNotes = within(bandedCard).getByLabelText("Edit banded notes");
    await user.clear(bandedNotes);
    await user.type(bandedNotes, "updated guidance");
    await user.click(within(bandedCard).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(mutations.some((m) => m.method === "PATCH" && m.url.includes("/banded") && m.body.notes === "updated guidance")).toBe(true);
    });

    const qualityCard = screen.getByRole("heading", { name: /Quality Flags/i }).closest(".admin-card") as HTMLElement;
    await user.click(within(qualityCard).getByRole("button", { name: "Edit" }));
    const qualInput = within(qualityCard).getByLabelText("Edit Quality");
    await user.clear(qualInput);
    await user.type(qualInput, "lens_fog");
    await user.click(within(qualityCard).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(mutations.some((m) => m.method === "PATCH" && m.url.includes("/quality") && m.body.quality === "lens_fog")).toBe(true);
    });
  });

  test("supports creating and editing templates", async () => {
    const user = userEvent.setup();
    const mutations: Array<{ method: string; url: string; body?: any }> = [];
    const db: Record<string, any[]> = {
      species: [{ id: "sp-1", species_code: "NESH", common_name: "newells_shearwater", scientific_name: "puffinus_newelli", category: "seabird" }],
      behaviors: [{ id: "bh-1", name: "sight" }],
      age: [{ id: "ag-1", code: "AHY", age: "after_hatch_year" }],
      banded: [
        { id: "bd-1", banded: "no", notes: "" },
        { id: "bd-2", banded: "yes", notes: "classify right or left" },
      ],
      templates: [
        { id: "tpl-1", label: "NESH - AHY - sight (banded: no)", species: "NESH", age: "AHY", behavior: "sight", banded: "no", notes: "" },
      ],
    };
    const originalFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        const urlStr = String(url);
        const table = urlStr.match(/\/rest\/v1\/([^?]+)/)?.[1];
        if (table && db[table]) {
          if (init?.method === "POST" || init?.method === "PATCH") {
            const body = JSON.parse(String(init.body));
            mutations.push({ method: init.method, url: urlStr, body });
            if (init.method === "POST") db[table].push({ id: `${table}-new`, ...body });
            else db[table][0] = { ...db[table][0], ...body };
            return Response.json(db[table]);
          }
          return Response.json(db[table]);
        }
        return originalFetch(url, init);
      }),
    );

    render(<ManagementDashboard onBack={() => {}} />);
    await user.click(screen.getByText(/Annotation Templates/i));

    await screen.findByText("NESH - AHY - sight (banded: no)");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.selectOptions(screen.getByLabelText("Edit template banded"), "yes");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mutations.some((m) => m.method === "PATCH" && m.body.banded === "yes")).toBe(true);
    });
  });

  test("supports adding and editing synced annotations via modal", async () => {
    const user = userEvent.setup();
    const mutations: Array<{ method: string; body?: any }> = [];
    const rows = [
      {
        id: "anno-1",
        start_filename: "img1.jpg",
        end_filename: "img2.jpg",
        camera_location: "WAIA_TC_RED1884",
        camera_unit: "KDOFAW015",
        retrieval_date: "2026-10-06",
        category: "seabird",
        species: "NESH",
        age: "AHY",
        banded: "no",
        behavior: "sight",
        quality: null,
        reviewer_name: "maddy_hartshorn",
        notes: "Initial",
        is_single_image: "false",
        created_at: "2026-10-06T12:00:00Z",
      },
    ];
    const originalFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        if (String(url).includes("/rest/v1/annotations")) {
          if (init?.method === "POST" || init?.method === "PATCH") {
            const body = JSON.parse(String(init.body));
            mutations.push({ method: init.method, body });
            return Response.json([body]);
          }
          return Response.json(rows);
        }
        return originalFetch(url, init);
      }),
    );

    render(<ManagementDashboard onBack={() => {}} />);
    await user.click(screen.getByRole("button", { name: /Annotations Database/i }));
    await screen.findByText("img1.jpg");

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const notesBox = screen.getByLabelText("Notes");
    await user.clear(notesBox);
    await user.type(notesBox, "Updated note");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(mutations.some((m) => m.method === "PATCH" && m.body.notes === "Updated note")).toBe(true);
    });
  });

  test("renders audit log items and displays detail modal when clicked", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const originalFetch = globalThis.fetch;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url, init) => {
        const urlStr = String(url);
        if (urlStr.includes("audit_logs")) {
          return new Response(
            JSON.stringify([
              {
                id: "audit-123",
                table_name: "cameras",
                action: "CREATE",
                record_id: "CAM-99",
                user_name: "AuditorAlice",
                old_data: null,
                new_data: { name: "CAM-99" },
                summary: 'Added Camera "CAM-99"',
                created_at: "2026-10-05T12:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return originalFetch(url, init);
      }),
    );

    render(<ManagementDashboard onBack={onBack} />);

    await user.click(screen.getByText(/Activity Log/i));

    await waitFor(() => {
      expect(screen.getAllByText("AuditorAlice").length).toBeGreaterThan(0);
      expect(screen.getByText('Added Camera "CAM-99"')).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^view$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Audit Entry Details/i)).toBeInTheDocument();
      expect(screen.getAllByText(/CAM-99/i).length).toBeGreaterThanOrEqual(1);
    });
  });
});

test("updates management lists for another user's insert, rename, and deletion", async () => {
  let cameras = [{ id: "c1", name: "CAM-1" }];
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    if (String(url).includes("/rest/v1/cameras")) return Response.json(cameras);
    return originalFetch(url, init);
  }));
  render(<ManagementDashboard onBack={() => {}} />);
  await screen.findByText("CAM-1");
  cameras = [{ id: "c1", name: "CAM-1" }, { id: "c2", name: "CAM-2" }];
  act(() => realtime.emit("cameras"));
  await screen.findByText("CAM-2");
  cameras = [{ id: "c1", name: "CAM-RENAMED" }];
  act(() => realtime.emit("cameras", { eventType: "UPDATE", new: { name: "CAM-RENAMED" }, old: { name: "CAM-1" } }));
  await screen.findByText("CAM-RENAMED");
  expect(screen.queryByText("CAM-1")).not.toBeInTheDocument();
  cameras = [];
  act(() => realtime.emit("cameras", { eventType: "DELETE", new: {}, old: { name: "CAM-RENAMED" } }));
  await waitFor(() => expect(screen.queryByText("CAM-RENAMED")).not.toBeInTheDocument());
});

test("updates the management annotation list after sync and deletion elsewhere", async () => {
  let rows: any[] = [];
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    if (String(url).includes("/rest/v1/annotations")) return Response.json(rows);
    return originalFetch(url, init);
  }));
  const user = userEvent.setup();
  render(<ManagementDashboard onBack={() => {}} />);
  await user.click(screen.getByText(/Annotations Database/i));
  await screen.findByText(/No annotations found in the database/);
  rows = [
    {
      id: "annotation-1",
      start_filename: "frame.jpg",
      end_filename: "frame.jpg",
      camera_location: "WAIA_TC_RED1884",
      camera_unit: "KDOFAW015",
      retrieval_date: "2026-10-06",
      category: "seabird",
      species: "NESH",
      age: "AHY",
      banded: "no",
      behavior: "sight",
      reviewer_name: "maddy_hartshorn",
      notes: "Shared observation",
      is_single_image: "true",
      created_at: "2026-10-06T12:00:00Z",
    },
  ];
  act(() => realtime.emit("annotations"));
  await screen.findByText("Shared observation");
  rows = [];
  act(() => realtime.emit("annotations", { eventType: "DELETE", new: {}, old: { id: "annotation-1" } }));
  await screen.findByText(/No annotations found in the database/);
  expect(screen.queryByText("Shared observation")).not.toBeInTheDocument();
});

test("reloads management data after reconnect without clearing an unfinished entry", async () => {
  let cameras = [{ id: "c1", name: "CAM-1" }];
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    if (String(url).includes("/rest/v1/cameras")) return Response.json(cameras);
    return originalFetch(url, init);
  }));
  const user = userEvent.setup();
  render(<ManagementDashboard onBack={() => {}} />);
  await screen.findByText("CAM-1");
  const entry = screen.getByPlaceholderText("e.g. KDOFAW015");
  await user.type(entry, "Draft camera");
  cameras = [{ id: "c2", name: "CAM-NEW" }];
  act(() => realtime.reconnect());
  await screen.findByText("CAM-NEW");
  expect(entry).toHaveValue("Draft camera");
});

test("reloads only changed tables after a burst", async () => {
  render(<ManagementDashboard onBack={() => {}} />);
  await screen.findByRole("heading", { name: /Active Camera Units/ });
  const fetchMock = vi.mocked(globalThis.fetch);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
  fetchMock.mockClear();
  act(() => {
    for (let i = 0; i < 20; i++) realtime.emit("cameras");
  });
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(fetchMock.mock.calls).toHaveLength(1);
  expect(String(fetchMock.mock.calls[0][0])).toContain("/cameras?");
});

test("shows the next annotation page and sends search and date filters to the database", async () => {
  const urls: URL[] = [];
  const original = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/annotations")) {
      urls.push(url);
      const offset = url.searchParams.get("or")?.includes("created_at.lt") ? 50 : 0;
      return Response.json(
        Array.from({ length: offset ? 1 : 51 }, (_, i) => ({
          id: `anno-${offset + i}`,
          start_filename: `frame-${offset + i}.jpg`,
          end_filename: `frame-${offset + i}.jpg`,
          camera_location: "WAIA_TC_RED1884",
          camera_unit: "KDOFAW015",
          retrieval_date: "2026-10-01",
          category: "seabird",
          species: "NESH",
          age: "AHY",
          banded: "no",
          behavior: "sight",
          reviewer_name: "KG",
          is_single_image: "true",
          created_at: "2026-10-01T00:00:00Z",
        })),
      );
    }
    return original(input, init);
  }));
  const user = userEvent.setup();
  render(<ManagementDashboard onBack={() => {}} />);
  await user.click(screen.getByRole("button", { name: /Annotations Database/ }));
  await screen.findByText("frame-0.jpg");
  expect(screen.queryByText("frame-50.jpg")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Next page" }));
  await screen.findByText("frame-50.jpg");
  expect(screen.queryByText("frame-0.jpg")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Previous page" }));
  await screen.findByText("frame-0.jpg");
  await user.type(screen.getByPlaceholderText(/Search annotations/), "nest");
  await waitFor(() => expect(urls.at(-1)?.searchParams.get("or")).toContain("nest"));
  await user.type(screen.getByLabelText("Retrieval date filter"), "2026-10-01");
  await waitFor(() => expect(urls.at(-1)?.searchParams.get("retrieval_date")).toBe("eq.2026-10-01"));
});

test("supports bulk selecting, exporting CSV, and bulk deleting annotations", async () => {
  const user = userEvent.setup();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

  const mutations: Array<{ method: string; url: string }> = [];
  let rows = [
    {
      id: "anno-a",
      start_filename: "a1.jpg",
      end_filename: "a2.jpg",
      camera_location: "WAIA_TC_RED1884",
      camera_unit: "KDOFAW015",
      retrieval_date: "2026-10-06",
      category: "seabird",
      species: "NESH",
      age: "AHY",
      banded: "no",
      behavior: "sight",
      reviewer_name: "KG",
      is_single_image: "false",
      created_at: "2026-10-06T12:00:00Z",
    },
    {
      id: "anno-b",
      start_filename: "b1.jpg",
      end_filename: "b1.jpg",
      camera_location: "WAIA_TC_RED1884",
      camera_unit: "KDOFAW015",
      retrieval_date: "2026-10-06",
      category: "predator",
      species: "FECA",
      age: "AD",
      banded: "no",
      behavior: "foraging",
      reviewer_name: "KG",
      is_single_image: "true",
      created_at: "2026-10-06T11:00:00Z",
    },
  ];

  const originalFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const urlStr = String(input);
      if (urlStr.includes("/rest/v1/annotations")) {
        if (init?.method === "DELETE") {
          mutations.push({ method: "DELETE", url: urlStr });
          rows = [];
          return Response.json([]);
        }
        return Response.json(rows);
      }
      if (urlStr.includes("/rest/v1/audit_logs") && init?.method === "POST") {
        mutations.push({ method: "POST", url: urlStr });
        return Response.json([], { status: 201 });
      }
      return originalFetch(input, init);
    }),
  );

  render(<ManagementDashboard onBack={() => {}} />);
  await user.click(screen.getByRole("button", { name: /Annotations Database/i }));
  await screen.findByText("a1.jpg");

  await user.click(screen.getByLabelText("Select all annotations on this page"));
  expect(screen.getByText("2 selected")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Export Selected CSV" }));
  expect(clickSpy).toHaveBeenCalledOnce();

  await user.click(screen.getByRole("button", { name: "Delete Selected (2)" }));
  await waitFor(() => {
    expect(mutations.some((m) => m.method === "DELETE" && m.url.includes("id=in."))).toBe(true);
    expect(mutations.some((m) => m.method === "POST" && m.url.includes("/audit_logs"))).toBe(true);
  });
});

test("opens and closes the Help dialog from the Management Dashboard topbar", async () => {
  const user = userEvent.setup();
  render(<ManagementDashboard onBack={() => {}} />);

  expect(screen.getByRole("heading", { level: 1, name: "Seabird NestCam" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Help" }));
  expect(screen.getByRole("heading", { name: "How Seabird NestCam Works" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Close help" }));
  expect(screen.queryByRole("heading", { name: "How Seabird NestCam Works" })).not.toBeInTheDocument();
});

test("exposes dialog semantics, single-image checkbox, keyboard inline edit, and preserves error alerts across realtime refreshes", async () => {
  const user = userEvent.setup();
  const originalFetch = globalThis.fetch;
  let cameras = [{ id: "cam-1", name: "CAM-1" }];
  let failAudit = true;

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const urlStr = String(input);
      if (urlStr.includes("/rest/v1/audit_logs")) {
        if (failAudit) return Response.json({ message: "Audit fetch failed." }, { status: 500 });
        return Response.json([
          {
            id: "audit-1",
            table_name: "cameras",
            action: "CREATE",
            user_name: "Alice",
            new_data: { name: "CAM-1" },
            summary: "Added CAM-1",
            created_at: "2026-10-05T12:00:00Z",
          },
        ]);
      }
      if (urlStr.includes("/rest/v1/cameras")) {
        if (init?.method === "PATCH") {
          const body = JSON.parse(String(init.body));
          cameras = [{ id: "cam-1", name: body.name }];
        }
        return Response.json(cameras);
      }
      return originalFetch(input, init);
    }),
  );

  render(<ManagementDashboard onBack={() => {}} />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Audit fetch failed.");
  cameras = [{ id: "cam-1", name: "CAM-1" }, { id: "cam-2", name: "CAM-2" }];
  act(() => realtime.emit("cameras"));
  await screen.findByText("CAM-2");
  expect(screen.getByRole("alert")).toHaveTextContent("Audit fetch failed.");

  const camerasCard = screen.getByRole("heading", { name: /Active Camera Units/i }).closest(".admin-card") as HTMLElement;
  await user.click(within(camerasCard).getAllByRole("button", { name: "Edit" })[0]);
  const editInput = within(camerasCard).getByLabelText("Edit Camera Unit");
  await user.keyboard("{Escape}");
  expect(within(camerasCard).queryByLabelText("Edit Camera Unit")).not.toBeInTheDocument();

  await user.click(within(camerasCard).getAllByRole("button", { name: "Edit" })[0]);
  const editInput2 = within(camerasCard).getByLabelText("Edit Camera Unit");
  await user.clear(editInput2);
  await user.type(editInput2, "CAM-10{Enter}");
  await within(camerasCard).findByText("CAM-10");

  await user.click(screen.getByRole("button", { name: /Annotations Database/i }));
  await user.click(screen.getByRole("button", { name: "Add Annotation" }));
  const annoDialog = screen.getByRole("dialog", { name: "Add Annotation" });
  expect(annoDialog).toHaveAttribute("aria-modal", "true");
  expect(within(annoDialog).getByRole("checkbox", { name: "Single image observation" })).toBeInTheDocument();
  await user.click(within(annoDialog).getByRole("button", { name: "Cancel" }));

  failAudit = false;
  await user.click(screen.getByRole("button", { name: "Refresh" }));
  await user.click(screen.getByRole("button", { name: /Activity Log/i }));
  await screen.findByText("Added CAM-1");
  await user.click(screen.getByRole("button", { name: /^view$/i }));
  const auditDialog = screen.getByRole("dialog", { name: "Audit Entry Details" });
  expect(auditDialog).toHaveAttribute("aria-modal", "true");
});
