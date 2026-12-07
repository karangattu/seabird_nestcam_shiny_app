import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
// @ts-expect-error ESM script without declaration file
import { loadSeedData, SEED_TABLES } from "./seed-supabase.mjs";

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "backups") continue;
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe("supabase seed data and schema", () => {
  test("seed-data.json has expected row counts, unique keys, categories, and apostrophes", () => {
    const data = loadSeedData() as Record<string, any[]>;

    for (const table of SEED_TABLES as string[]) {
      expect(Array.isArray(data[table])).toBe(true);
    }

    expect(data.cameras).toHaveLength(332);
    expect(data.site_locations).toHaveLength(318);
    expect(data.team_members).toHaveLength(6);
    expect(data.species).toHaveLength(36);
    expect(data.behaviors).toHaveLength(11);
    expect(data.age).toHaveLength(3);
    expect(data.banded).toHaveLength(2);
    expect(data.quality).toHaveLength(7);
    expect(data.templates).toHaveLength(47);

    expect(new Set(data.cameras.map((r) => r.name)).size).toBe(332);
    expect(new Set(data.site_locations.map((r) => r.name)).size).toBe(318);
    expect(new Set(data.templates.map((r) => r.label)).size).toBe(47);

    const byCode = new Map<string, any>(data.species.map((s) => [s.species_code, s]));
    expect(byCode.get("AKEK")?.common_name).toBe("akeke'e");
    expect(byCode.get("IIWI")?.common_name).toBe("i'iwi");
    expect(byCode.get("AMAK")?.common_name).toBe("Kaua'i 'amakihi");
    expect(new Set(data.species.map((s) => s.category))).toEqual(
      new Set(["seabird", "native_bird", "predator"]),
    );
  });

  test("schema.sql and migration SQL include new tables, backup schema, and escaped apostrophes", () => {
    const schemaSql = readFileSync(path.resolve("supabase/schema.sql"), "utf8");
    const migrationSql = readFileSync(
      path.resolve("supabase/migrations/202612070001_new_tables_schema_and_seed.sql"),
      "utf8",
    );

    for (const sql of [schemaSql, migrationSql]) {
      expect(sql).toContain("public.age");
      expect(sql).toContain("public.banded");
      expect(sql).toContain("public.quality");
      expect(sql).toContain("'Kaua''i ''amakihi'");
      expect(sql).toContain("INSERT INTO public.templates");
    }

    expect(migrationSql).toContain("CREATE SCHEMA IF NOT EXISTS backup_pre_reseed;");
  });

  test("no code in src/, scripts/, or supabase/ references tables needed", () => {
    const files = [...walkFiles("src"), ...walkFiles("scripts"), ...walkFiles("supabase")];
    for (const file of files) {
      if (file.endsWith("seed-supabase.test.ts")) continue;
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(/tables needed/i);
    }
  });
});
