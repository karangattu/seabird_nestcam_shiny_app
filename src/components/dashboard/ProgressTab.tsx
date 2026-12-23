"use client";

import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { formatQualityLabel } from "@/lib/annotation-data";
import { batchKey, coveredNames, type Batch, type Marker } from "@/lib/review";
import { subscribeToDatabaseChanges } from "@/lib/realtime";
import { ProgressNotice, readPages, useReviewProgress, type Decision, type Inventory } from "../ReviewProgress";

type Observation = Marker & { category?: string; species: string; quality: string | null; reviewer_name: string; behavior: string };
type Coverage = Batch & { total: number | null; reviewed: number | null; observations: number; empty: number };

function isEmpty(row: Observation) {
  return row.category?.toLowerCase() === "empty" || row.species === "EMPT";
}

export function summarize(inventories: Inventory[], observations: Observation[], decisions: Decision[]): Coverage[] {
  const groups = new Map<string, { batch: Batch; files?: string[]; rows: Marker[]; empty: number }>();
  function group(batch: Batch) {
    const key = batchKey(batch);
    if (!groups.has(key)) groups.set(key, { batch, rows: [], empty: 0 });
    return groups.get(key)!;
  }
  for (const row of inventories) group(row).files = row.filenames;
  for (const row of observations) {
    const item = group(row);
    item.rows.push(row);
    if (isEmpty(row)) item.empty++;
  }
  for (const row of decisions) {
    const item = group(row);
    item.rows.push(row);
    item.empty++;
  }
  return [...groups.values()]
    .map(({ batch, files, rows, empty }) => {
      const valid = files?.length && new Set(files).size === files.length ? files : null;
      return {
        camera_location: batch.camera_location,
        camera_unit: batch.camera_unit,
        retrieval_date: batch.retrieval_date,
        total: valid?.length ?? null,
        reviewed: valid ? coveredNames(valid, batch, rows).size : null,
        observations: rows.length - empty,
        empty,
      };
    })
    .sort((a, b) => b.retrieval_date.localeCompare(a.retrieval_date) || a.camera_unit.localeCompare(b.camera_unit));
}

function download(rows: Coverage[]) {
  const keys = [
    "Location",
    "Camera",
    "Retrieval date",
    "Reviewed",
    "Remaining",
    "Total",
    "Observations",
    "No activity decisions",
  ];
  const csv = [
    keys,
    ...rows.map((row) => [
      row.camera_location,
      row.camera_unit,
      row.retrieval_date,
      row.reviewed,
      row.total === null ? null : row.total - (row.reviewed ?? 0),
      row.total,
      row.observations,
      row.empty,
    ]),
  ]
    .map((line) =>
      line
        .map((item) => {
          const value = String(item ?? "")
            .replace(/^([=+@-])/, "'$1")
            .replaceAll('"', '""');
          return '"' + value + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "review-progress.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Counts({ title, values }: { title: string; values: string[] }) {
  const entries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const name of values) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [values]);
  return (
    <section>
      <h3>{title}</h3>
      {!entries.length && <p>No records</p>}
      {entries.map(([name, n]) => (
        <div className="progress-count" key={name}>
          <span>{name.replaceAll("_", " ")}</span>
          <strong>{n}</strong>
        </div>
      ))}
    </section>
  );
}

export function ProgressTab() {
  const progress = useReviewProgress();
  const setShowInventory = progress?.setShowInventory;
  const [rows, setRows] = useState<Observation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState("");
  const [date, setDate] = useState("");
  useEffect(() => {
    setShowInventory?.(true);
    let latest = 0;
    async function load() {
      const ticket = ++latest;
      try {
        const next = await readPages<Observation>(
          "annotations",
          "id,camera_location,camera_unit,retrieval_date,start_filename,end_filename,category,species,behavior,reviewer_name,quality",
        );
        if (ticket === latest) {
          setRows(next);
          setError(false);
        }
      } catch {
        if (ticket === latest) setError(true);
      } finally {
        if (ticket === latest) setLoading(false);
      }
    }
    void load();
    const unsubscribe = subscribeToDatabaseChanges("progress-observations", ["annotations"], () => void load());
    window.addEventListener("online", load);
    return () => {
      latest++;
      unsubscribe();
      window.removeEventListener("online", load);
      setShowInventory?.(false);
    };
  }, [setShowInventory]);
  const coverage = useMemo(
    () => summarize(progress?.inventories ?? [], rows, progress?.decisions ?? []),
    [progress?.inventories, rows, progress?.decisions],
  );
  const { filtered, observations, decisions, flagged, reviewerValues, speciesValues, qualityValues } = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const matches = (row: Batch) =>
      (!date || row.retrieval_date === date) &&
      (!q || (row.camera_unit + " " + row.camera_location).toLowerCase().includes(q));
    const filteredRows = coverage.filter(matches);
    const obsRows = rows.filter(matches);
    const decisionRows = progress?.decisions.filter(matches) ?? [];
    const flagIds = new Set(progress?.flags.map((flag) => flag.id));
    return {
      filtered: filteredRows,
      observations: obsRows,
      decisions: decisionRows,
      flagged: obsRows.filter((row) => flagIds.has(row.id)),
      reviewerValues: [...obsRows, ...decisionRows].map((row) => row.reviewer_name),
      speciesValues: obsRows.filter((row) => !isEmpty(row)).map((row) => row.species),
      qualityValues: obsRows.map((row) => row.quality ?? ""),
    };
  }, [coverage, date, filter, progress?.decisions, progress?.flags, rows]);

  return (
    <section className="admin-card progress-panel" aria-label="Review progress">
      <div className="section-heading">
        <h2>Review progress</h2>
        <button
          type="button"
          className="button button-secondary"
          disabled={!filtered.length || error}
          onClick={() => download(filtered)}
        >
          <Download size={16} aria-hidden="true" /> Export progress CSV
        </button>
      </div>
      <ProgressNotice />
      <div className="review-navigation form-grid">
        <label>
          Camera or location
          <input type="search" placeholder="All cameras" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </label>
        <label>
          Retrieval date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <button
          type="button"
          className="button"
          onClick={() => {
            setDate("");
            setFilter("");
          }}
        >
          Clear filters
        </button>
      </div>
      {loading || progress?.loading ? (
        <p>Loading review data…</p>
      ) : error ? (
        <p className="inline-error" role="alert">Could not load observations. Check the connection and refresh.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  {[
                    "Camera",
                    "Location",
                    "Retrieved",
                    "Reviewed",
                    "Remaining",
                    "Total",
                    "Coverage",
                    "Observations",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={batchKey(row)}>
                    <td className="ident">{row.camera_unit}</td>
                    <td className="ident">{row.camera_location}</td>
                    <td>{row.retrieval_date}</td>
                    <td>{row.reviewed ?? "—"}</td>
                    <td>{row.total == null ? "—" : row.total - (row.reviewed ?? 0)}</td>
                    <td>{row.total ?? "—"}</td>
                    <td>
                      {row.total ? (
                        <>
                          <progress
                            aria-label={row.camera_unit + " coverage"}
                            max={row.total}
                            value={row.reviewed ?? 0}
                          />{" "}
                          {row.reviewed && row.reviewed * 100 < row.total
                            ? "<1"
                            : Math.floor((100 * (row.reviewed ?? 0)) / row.total)}
                          %
                        </>
                      ) : (
                        "Unknown"
                      )}
                    </td>
                    <td>{row.observations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filtered.length && <p>No matching retrievals.</p>}
          <p>
            Coverage counts unique frames in confirmed inventories. Use Set inventory in the workspace to supply missing
            totals.
          </p>
          <div className="progress-breakdown">
            <Counts title="Review actions by reviewer" values={reviewerValues} />
            <Counts title="Observations by species" values={speciesValues} />
            <Counts title="Quality flags" values={qualityValues} />
          </div>
          <h3>Second opinions ({flagged.length})</h3>
          {!flagged.length && <p>Flag a synced row in Saved annotations to request a second opinion.</p>}
          {flagged.map((row) => (
            <div className="progress-count" key={row.id}>
              <span className="ident">
                {row.camera_unit} · {row.retrieval_date} · {row.start_filename} – {row.end_filename} · {row.species}{" "}
                {row.behavior} {row.quality ? formatQualityLabel(row.quality) : ""} · {row.reviewer_name}
              </span>
              <button
                type="button"
                className="button"
                onClick={() =>
                  progress?.change({
                    table: "review_flags",
                    row: { id: row.id, reviewer_name: row.reviewer_name },
                    remove: true,
                  })
                }
              >
                Resolve
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
