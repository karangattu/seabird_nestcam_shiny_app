import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { loadSupabaseCredentials, runBackup } from "./backup-supabase.mjs";

export const SEED_TABLES = [
  "cameras",
  "site_locations",
  "team_members",
  "species",
  "behaviors",
  "age",
  "banded",
  "quality",
  "templates",
];

export function loadSeedData(rootDir = process.cwd()) {
  const seedPath = path.join(rootDir, "supabase", "seed-data.json");
  return JSON.parse(readFileSync(seedPath, "utf8"));
}

async function replaceTableRows(supabase, table, rows) {
  const { error: deleteError } = await supabase.from(table).delete().not("id", "is", null);
  if (deleteError) {
    throw new Error(`Failed clearing ${table}: ${deleteError.message}`);
  }

  const batchSize = 200;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const { error: insertError } = await supabase.from(table).insert(batch);
    if (insertError) {
      throw new Error(`Failed inserting into ${table}: ${insertError.message}`);
    }
  }
}

export async function runSeed(args = process.argv.slice(2)) {
  const dryRun = args.includes("--dry-run");
  const skipBackup = args.includes("--no-backup");
  const tables = loadSeedData();

  if (dryRun) {
    console.log("Dry run — loaded seed tables from supabase/seed-data.json:");
    for (const table of SEED_TABLES) {
      console.log(`  ${table}: ${tables[table].length} rows`);
    }
    return;
  }

  if (!skipBackup) {
    console.log("Taking pre-seed backup of existing Supabase tables...");
    const { backupDir } = await runBackup();
    console.log(`Backup complete: ${backupDir}`);
  }

  const { url, key } = loadSupabaseCredentials();
  const supabase = createClient(url, key);

  for (const table of SEED_TABLES) {
    await replaceTableRows(supabase, table, tables[table]);
    console.log(`Seeded ${table}: ${tables[table].length} rows`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runSeed().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
