// Applies db/schema.sql and seeds default rules, tuning, source trust and event impacts.
// Usage: npx tsx --env-file=.env.local scripts/migrate.ts
// Optional: --macro "CPI=2026-12-15T13:30:00Z" "FOMC=2026-12-16T19:00:00Z" to add macro releases.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { query, sql } from "../src/lib/db";
import { ensureSeeded } from "../src/lib/state";

function statements(text: string): string[] {
  return text
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  const schema = readFileSync(join(process.cwd(), "db", "schema.sql"), "utf8");
  for (const s of statements(schema)) await query(s);
  console.log("Schema applied.");
  await ensureSeeded();
  console.log("Defaults seeded.");

  const i = process.argv.indexOf("--macro");
  if (i > -1) {
    for (const arg of process.argv.slice(i + 1)) {
      const [event, at] = arg.split("=");
      if (!event || !at || Number.isNaN(Date.parse(at))) {
        console.warn(`Skipping "${arg}" (expected NAME=ISO-TIME)`);
        continue;
      }
      await sql`INSERT INTO macro_calendar (event, at) VALUES (${event}, ${at}) ON CONFLICT DO NOTHING`;
      console.log(`Macro event added: ${event} at ${at}`);
    }
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
