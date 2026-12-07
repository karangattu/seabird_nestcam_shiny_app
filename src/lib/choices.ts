import { supabase } from "./supabase";
import type { DynamicChoices } from "./annotation-data";

const PAGE_SIZE = 1000;

const fields = {
  cameras: { key: "cameras", columns: "id, name", order: "name" },
  site_locations: { key: "locations", columns: "id, name", order: "name" },
  species: { key: "species", columns: "id, species_code, common_name, scientific_name, category", order: "species_code" },
  behaviors: { key: "behaviors", columns: "id, name", order: "name" },
  age: { key: "ages", columns: "id, age, code", order: "code" },
  banded: { key: "banded", columns: "id, banded, notes", order: "banded" },
  quality: { key: "qualities", columns: "id, quality", order: "quality" },
  team_members: { key: "teamMembers", columns: "id, name", order: "name" },
  templates: { key: "templates", columns: "id, label, species, age, behavior, banded, notes", order: "label" },
} as const;

export type ChoiceTable = keyof typeof fields;

function normalizeRow(table: ChoiceTable, row: Record<string, any>) {
  if (table === "species") {
    return {
      id: row.id,
      species_code: String(row.species_code ?? ""),
      common_name: String(row.common_name ?? ""),
      scientific_name: String(row.scientific_name ?? ""),
      category: String(row.category ?? ""),
    };
  }
  if (table === "age") {
    return { id: row.id, age: String(row.age ?? ""), code: String(row.code ?? "") };
  }
  if (table === "banded") {
    return { id: row.id, banded: String(row.banded ?? ""), notes: String(row.notes ?? "") };
  }
  if (table === "quality") {
    return { id: row.id, quality: String(row.quality ?? "") };
  }
  if (table === "templates") {
    return {
      id: row.id,
      label: String(row.label ?? ""),
      species: String(row.species ?? ""),
      age: String(row.age ?? ""),
      behavior: String(row.behavior ?? ""),
      banded: String(row.banded ?? ""),
      notes: String(row.notes ?? ""),
    };
  }
  return { id: row.id, name: String(row.name ?? "") };
}

export async function fetchChoiceTable(table: ChoiceTable): Promise<Partial<DynamicChoices>> {
  const field = fields[table];
  const rows: Record<string, any>[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(field.columns)
      .order(field.order)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || !Array.isArray(data)) break;
    rows.push(...(data as Record<string, any>[]));
    if (data.length < PAGE_SIZE) break;
  }

  return { [field.key]: rows.map((row) => normalizeRow(table, row)) } as Partial<DynamicChoices>;
}
