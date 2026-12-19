import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { ProgressTab, summarize } from "./ProgressTab";
import { ReviewProgressProvider } from "../ReviewProgress";
import { realtime } from "@/test/realtime";

vi.mock("@/lib/supabase", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/supabase")>();
  const { mockRealtime } = await import("@/test/realtime");
  return { ...original, supabase: mockRealtime(original.supabase) };
});
const batch = { camera_unit: "A", camera_location: "Point", retrieval_date: "2026-12-11", reviewer_name: "Ari" };
const inventory = { ...batch, filenames: ["a", "b", "c", "d"], updated_at: "now" };
const observation = {
  ...batch,
  id: "obs",
  start_filename: "a",
  end_filename: "b",
  species: "NESH",
  behavior: "pair",
  quality: null,
};
const decision = {
  ...batch,
  id: "decision",
  start_filename: "b",
  end_filename: "c",
  created_at: "now",
  reviewer_name: "Jay",
};

test("counts frames once across reviewers and leaves unindexed retrievals unknown", () => {
  expect(summarize([inventory], [observation, { ...observation, camera_unit: "B" }], [decision])).toMatchObject([
    { camera_unit: "A", reviewed: 3, total: 4, observations: 1, empty: 1 },
    { camera_unit: "B", reviewed: null, total: null, observations: 1 },
  ]);
});

test("reports team changes and resolves a second opinion", async () => {
  const db: Record<string, unknown[]> = {
    annotations: [observation],
    review_inventories: [inventory],
    review_flags: [{ id: "obs", reviewer_name: "Ari" }],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const table = new URL(String(input)).pathname.split("/").pop()!;
      if (init?.method === "DELETE") db[table] = [];
      return Response.json(db[table] ?? []);
    }),
  );
  render(
    <ReviewProgressProvider>
      <ProgressTab />
    </ReviewProgressProvider>,
  );
  await screen.findByText("50%");
  db.review_decisions = [decision];
  act(() => realtime.emit("review_decisions"));
  await screen.findByText("75%");
  await userEvent.click(screen.getByRole("button", { name: "Resolve" }));
  await waitFor(() => expect(db.review_flags).toHaveLength(0));
  expect(screen.getByText("Second opinions (0)")).toBeInTheDocument();
});

test("keeps local progress and retries after a missing migration", async () => {
  let available = false;
  const queue = "nest-progress-outbox-v1";
  localStorage.setItem(
    queue,
    JSON.stringify([
      { table: "review_decisions", row: decision },
      { table: "review_inventories", row: inventory },
    ]),
  );
  const written: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const table = new URL(String(input)).pathname.split("/").pop()!;
      if (table === "annotations") return Response.json([]);
      if (!available) return Response.json({ code: "PGRST205", message: "missing table" }, { status: 404 });
      if (init?.method === "POST") written.push(table);
      return Response.json([]);
    }),
  );
  render(
    <ReviewProgressProvider>
      <ProgressTab />
    </ReviewProgressProvider>,
  );
  await screen.findByText(/needs the v0.3.0/);
  expect(await screen.findByText("50%")).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem(queue)!)).toHaveLength(2);
  available = true;
  await userEvent.click(screen.getByText("Retry progress"));
  await waitFor(() => expect(JSON.parse(localStorage.getItem(queue)!)).toHaveLength(0));
  expect(written).toEqual(["review_decisions", "review_inventories"]);
});

test("counts auto-sequenced Empty frames toward coverage without reporting bird observations", () => {
  expect(summarize([inventory], [{ ...observation, category: "empty", species: "EMPT" }], [])).toMatchObject([
    { reviewed: 2, observations: 0, empty: 1 },
  ]);
});
