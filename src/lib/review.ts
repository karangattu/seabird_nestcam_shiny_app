export type Batch = { camera_location: string; camera_unit: string; retrieval_date: string };
export type Marker = Batch & { id: string; start_filename: string; end_filename: string };

export function batchKey(batch: Batch) {
  return JSON.stringify([batch.camera_location, batch.camera_unit, batch.retrieval_date]);
}

export function hasBatch(batch: Batch) {
  return !!batch.camera_location && !!batch.camera_unit && !!batch.retrieval_date;
}

export function sameBatch(a: Batch, b: Batch) {
  return (
    hasBatch(a) &&
    a.camera_location === b.camera_location &&
    a.camera_unit === b.camera_unit &&
    a.retrieval_date === b.retrieval_date
  );
}

// An endpoint cannot identify a frame if the selection contains duplicate names.
export function indexFrames(names: string[]) {
  const positions = new Map<string, number>();
  names.forEach((name, i) => positions.set(name, positions.has(name) ? -1 : i));
  return positions;
}

export function coveredNames(names: string[], batch: Batch, rows: Iterable<Marker>) {
  const positions = indexFrames(names);
  const covered = new Set<string>();
  // Difference array keeps even heavily overlapping ranges linear in frames + annotations.
  const changes = new Int32Array(names.length + 1);
  for (const row of rows) {
    if (!sameBatch(batch, row)) continue;
    const start = positions.get(row.start_filename) ?? -1;
    const end = positions.get(row.end_filename) ?? -1;
    if (start < 0 || end < 0) {
      if (start >= 0) covered.add(names[start]);
      if (end >= 0) covered.add(names[end]);
      continue;
    }
    changes[Math.min(start, end)]++;
    changes[Math.max(start, end) + 1]--;
  }
  let depth = 0;
  names.forEach((name, i) => {
    depth += changes[i];
    if (depth > 0 && positions.get(name) === i) covered.add(name);
  });
  return covered;
}
