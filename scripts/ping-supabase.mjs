import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { loadSupabaseCredentials } from "./backup-supabase.mjs";

// Small reference table with a public-read policy (see supabase/schema.sql).
// Reading one row is enough to prove the database answers and to count as
// activity, without downloading data or writing anything.
export const PING_TABLE = "cameras";

export async function pingSupabase(supabase) {
  const { data, error } = await supabase.from(PING_TABLE).select("id").limit(1);
  if (error) {
    throw new Error(error.message);
  }
  return data?.length ?? 0;
}

export async function runPing(options = {}) {
  let url;
  let key;
  try {
    ({ url, key } = loadSupabaseCredentials(options.rootDir ?? process.cwd()));
  } catch {
    throw new Error(
      "Missing Supabase URL or key. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (environment / GitHub secrets).",
    );
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: AbortSignal.timeout(30_000) }),
    },
  });

  const rows = await pingSupabase(supabase);
  return { host: safeHost(url), rows };
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return "unknown host";
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runPing()
    .then(({ host, rows }) => {
      console.log(`Supabase ping OK (${host}): read ${rows} row(s) from ${PING_TABLE}.`);
    })
    .catch((err) => {
      console.error(`Supabase ping failed: ${err.message}`);
      process.exit(1);
    });
}
