"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { subscribeToDatabaseChanges } from "@/lib/realtime";
import { batchKey, type Batch, type Marker } from "@/lib/review";
import { readPreference } from "./workspace/session";

export type Inventory = Batch & { filenames: string[]; reviewer_name: string; updated_at: string };
export type Decision = Marker & { reviewer_name: string; created_at: string };
type Flag = { id: string; reviewer_name: string };
type Change =
  | { table: "review_inventories"; row: Inventory; remove?: false }
  | { table: "review_decisions"; row: Decision; remove?: boolean }
  | { table: "review_flags"; row: Flag; remove?: boolean };
const tables = ["review_decisions", "review_flags", "review_inventories"] as const;
const QUEUE = "nest-progress-outbox-v1";
type Data = { decisions: Decision[]; flags: Flag[]; inventories: Inventory[] };
const empty: Data = { decisions: [], flags: [], inventories: [] };

export async function readPages<T>(table: string, columns = "*", size = 500) {
  const rows: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    let query = supabase.from(table).select(columns).order("id").limit(size);
    if (cursor) query = query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw error;
    if (!Array.isArray(data)) return rows;
    rows.push(...(data as T[]));
    if (data.length < size) return rows;
    cursor = (data.at(-1) as unknown as { id: string }).id;
  }
}

function overlay(data: Data, changes: Change[]): Data {
  const decisions = new Map(data.decisions.map((row) => [row.id, row]));
  const flags = new Map(data.flags.map((row) => [row.id, row]));
  const inventories = new Map(data.inventories.map((row) => [batchKey(row), row]));
  for (const change of changes) {
    if (change.table === "review_inventories") inventories.set(batchKey(change.row), change.row);
    else if (change.table === "review_decisions") {
      if (change.remove) decisions.delete(change.row.id);
      else decisions.set(change.row.id, change.row);
    } else if (change.remove) flags.delete(change.row.id);
    else flags.set(change.row.id, change.row);
  }
  return { decisions: [...decisions.values()], flags: [...flags.values()], inventories: [...inventories.values()] };
}

function explain(error: unknown) {
  const code = (error as { code?: string })?.code;
  return code === "PGRST205" || code === "42P01"
    ? "Shared progress needs the v0.3.0 database migration. Progress changes stay on this device."
    : "Shared progress unavailable. Check your connection and retry.";
}

function useStore() {
  const [data, setData] = useState<Data>(empty);
  const [pending, setPending] = useState(() => readPreference<Change[]>(QUEUE, []));
  const queue = useRef(pending);
  const [error, setError] = useState("");
  const [writeError, setWriteError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showInventory, setShowInventory] = useState(false);
  const running = useRef(false);
  const request = useRef(0);
  const refresh = useCallback(
    async (includeInventory = showInventory) => {
      const id = ++request.current;
      try {
        const [decisions, flags, inventories] = await Promise.all([
          readPages<Decision>("review_decisions"),
          readPages<Flag>("review_flags"),
          includeInventory ? readPages<Inventory>("review_inventories", "*", 10) : null,
        ]);
        if (id !== request.current) return;
        setData((previous) => ({ decisions, flags, inventories: inventories ?? previous.inventories }));
        setError("");
      } catch (err) {
        if (id === request.current) setError(explain(err));
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [showInventory],
  );

  const persist = useCallback((next: Change[]) => {
    try {
      localStorage.setItem(QUEUE, JSON.stringify(next));
      queue.current = next;
      setPending(next);
      return true;
    } catch {
      setWriteError("Device storage full. Change was not saved. Free space and retry.");
      return false;
    }
  }, []);

  const flush = useCallback(async () => {
    if (running.current || !navigator.onLine) return;
    running.current = true;
    try {
      while (queue.current.length) {
        const change = queue.current[0];
        const table = supabase.from(change.table);
        const result = change.remove
          ? await table.delete().eq("id", change.row.id)
          : await table.upsert<Record<string, unknown>>(change.row, {
              onConflict: change.table === "review_inventories" ? "camera_location,camera_unit,retrieval_date" : "id",
            });
        // A flag queued offline becomes obsolete if its annotation was deleted.
        if (result.error && !(change.table === "review_flags" && result.error.code === "23503")) throw result.error;
        if (!result.error) setData((previous) => overlay(previous, [change]));
        if (!persist(queue.current.slice(1))) break;
        setWriteError("");
      }
    } catch (err) {
      setWriteError(explain(err));
    } finally {
      running.current = false;
    }
  }, [persist]);

  // A bulk preview may have been open long enough to miss a remote decision.
  // Reapply this device's outbox to the refreshed rows before checking coverage.
  const refreshDecisions = useCallback(async () => {
    const decisions = await readPages<Decision>("review_decisions");
    setData(previous => ({ ...previous, decisions }));
    return overlay({ ...empty, decisions }, queue.current).decisions;
  }, []);

  const retry = useCallback(() => {
    void refresh();
    void flush();
  }, [refresh, flush]);
  useEffect(() => {
    retry();
    const unsubscribe = subscribeToDatabaseChanges(
      "review-progress",
      tables,
      (changed) => void refresh(showInventory && changed.includes("review_inventories")),
    );
    window.addEventListener("online", retry);
    return () => {
      ++request.current;
      unsubscribe();
      window.removeEventListener("online", retry);
    };
  }, [retry, refresh, showInventory]);

  const change = useCallback(
    (item: Change) => {
      if (!persist([...queue.current, item])) return false;
      void flush();
      return true;
    },
    [persist, flush],
  );
  const merged = useMemo(() => overlay(data, pending), [data, pending]);
  return { ...merged, pending: pending.length, error: writeError || error, loading, change, retry, refreshDecisions, setShowInventory };
}

const Context = createContext<ReturnType<typeof useStore> | null>(null);
export function ReviewProgressProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useReviewProgress() {
  return useContext(Context);
}
export function ProgressNotice() {
  const state = useReviewProgress();
  if (!state || (!state.error && !state.pending)) return null;
  return (
    <div id="progress-status" className="progress-notice" role="status">
      {state.error} {state.pending > 0 && <span>{state.pending} progress change(s) pending</span>}
      <button type="button" className="button" onClick={state.retry}>
        Retry progress
      </button>
    </div>
  );
}
