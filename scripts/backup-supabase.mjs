import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

export const BACKUP_TABLES = [
  "cameras",
  "site_locations",
  "species",
  "behaviors",
  "age",
  "banded",
  "quality",
  "team_members",
  "templates",
  "annotations",
  "audit_logs",
  "review_inventories",
  "review_decisions",
  "review_flags",
];

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const values = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    values[key] = val.replaceAll("\\n", "\n");
  }
  return values;
}

export function loadSupabaseCredentials(rootDir = process.cwd()) {
  const fileEnv = {
    ...parseEnvFile(path.join(rootDir, ".env")),
    ...parseEnvFile(path.join(rootDir, ".env.local")),
  };
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    fileEnv.NEXT_PUBLIC_SUPABASE_URL ||
    fileEnv.SUPABASE_URL ||
    "";
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    fileEnv.SUPABASE_SERVICE_ROLE_KEY ||
    fileEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    fileEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    fileEnv.SUPABASE_ANON_KEY ||
    "";

  if (!url || !key) {
    throw new Error("Missing Supabase URL or key in environment / .env");
  }

  return { url, key };
}

async function fetchAllRows(supabase, table) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from(table).select("*").range(from, from + pageSize - 1);
    if (error) {
      return { rows: null, error: error.message };
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return { rows, error: null };
}

export async function runBackup(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const { url, key } = loadSupabaseCredentials(rootDir);
  const supabase = createClient(url, key);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(rootDir, "supabase", "backups", stamp);
  mkdirSync(backupDir, { recursive: true });

  const manifest = {
    created_at: new Date().toISOString(),
    supabase_url: url,
    tables: {},
  };

  let unreachableErrors = 0;
  for (const table of BACKUP_TABLES) {
    const { rows, error } = await fetchAllRows(supabase, table);
    if (error) {
      manifest.tables[table] = { status: "error", error };
      if (/fetch failed|526|Invalid SSL|ENOTFOUND|ECONNREFUSED|timeout/i.test(error)) {
        unreachableErrors++;
      }
      continue;
    }
    writeFileSync(path.join(backupDir, `${table}.json`), JSON.stringify(rows, null, 2), "utf8");
    manifest.tables[table] = { status: "ok", count: rows.length };
  }

  writeFileSync(path.join(backupDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");

  if (unreachableErrors === BACKUP_TABLES.length) {
    throw new Error(
      `Supabase appears unreachable or paused (${manifest.tables[BACKUP_TABLES[0]]?.error?.slice(0, 180)}). Backup aborted.`,
    );
  }

  const okCount = Object.values(manifest.tables).filter((t) => t.status === "ok").length;
  if (okCount === 0) {
    throw new Error("Could not back up any Supabase table. Aborting.");
  }

  return { backupDir, manifest };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runBackup()
    .then(({ backupDir, manifest }) => {
      console.log(`Backup saved to ${backupDir}`);
      for (const [table, info] of Object.entries(manifest.tables)) {
        console.log(`  ${table}: ${info.status === "ok" ? `${info.count} rows` : `skipped (${info.error})`}`);
      }
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
