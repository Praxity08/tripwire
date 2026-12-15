// Reading and writing the system's adjustable state: rules, tuning, source trust, impact, lessons.

import { sql } from "./db";
import {
  DEFAULT_RULES,
  DEFAULT_TUNING,
  EVENT_TYPES,
  RulesSchema,
  SOURCE_KINDS,
  STARTING_IMPACT,
  STARTING_TRUST,
  type EventType,
  type Rules,
  type SourceKind,
  type Tuning,
  type TuningKey,
} from "./config";
import { env } from "./env";

/** Inserts default rows the first time the system runs. Idempotent. */
export async function ensureSeeded() {
  for (const [k, t] of Object.entries(DEFAULT_TUNING)) {
    await sql`INSERT INTO tuning (parameter, value, min_value, max_value) VALUES (${k}, ${t.value}, ${t.min}, ${t.max})
              ON CONFLICT (parameter) DO NOTHING`;
  }
  for (const s of SOURCE_KINDS) {
    await sql`INSERT INTO source_trust (source_kind, trust) VALUES (${s}, ${STARTING_TRUST[s]}) ON CONFLICT DO NOTHING`;
  }
  for (const e of EVENT_TYPES) {
    await sql`INSERT INTO event_stats (event_type, base_impact) VALUES (${e}, ${STARTING_IMPACT[e]}) ON CONFLICT DO NOTHING`;
  }
  const r = await sql`SELECT 1 FROM rule_versions LIMIT 1`;
  if (r.length === 0) {
    await sql`INSERT INTO rule_versions (rules, summary) VALUES (${JSON.stringify(DEFAULT_RULES)}, ${"Starting rules (brief)"})`;
  }
}

export async function getRules(): Promise<Rules> {
  const rows = await sql`SELECT rules FROM rule_versions ORDER BY id DESC LIMIT 1`;
  const merged = { ...DEFAULT_RULES, ...(rows[0]?.rules ?? {}) };
  const parsed = RulesSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_RULES;
}

export async function saveRules(rules: Rules, summary: string, emailId: string | null) {
  await sql`INSERT INTO rule_versions (rules, summary, source_email_id) VALUES (${JSON.stringify(rules)}, ${summary}, ${emailId})`;
}

export interface TuningRow {
  value: number;
  min: number;
  max: number;
  locked: boolean;
}

export async function getTuningRows(): Promise<Record<TuningKey, TuningRow>> {
  const rows = await sql`SELECT parameter, value, min_value, max_value, locked_by_email_id FROM tuning`;
  const out = {} as Record<TuningKey, TuningRow>;
  for (const k of Object.keys(DEFAULT_TUNING) as TuningKey[]) {
    const r = rows.find((x) => x.parameter === k);
    const d = DEFAULT_TUNING[k];
    out[k] = r
      ? { value: Number(r.value), min: Number(r.min_value), max: Number(r.max_value), locked: !!r.locked_by_email_id }
      : { value: d.value, min: d.min, max: d.max, locked: false };
  }
  return out;
}

export async function getTuning(): Promise<Tuning> {
  const rows = await getTuningRows();
  return Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.value])) as Tuning;
}

export async function setTuning(key: TuningKey, value: number, lockedByEmailId?: string) {
  if (lockedByEmailId) {
    await sql`UPDATE tuning SET value = ${value}, locked_by_email_id = ${lockedByEmailId}, updated_at = now() WHERE parameter = ${key}`;
  } else {
    await sql`UPDATE tuning SET value = ${value}, updated_at = now() WHERE parameter = ${key}`;
  }
}

export async function getTrust(): Promise<Record<SourceKind, number>> {
  const rows = await sql`SELECT source_kind, trust FROM source_trust`;
  const out = { ...STARTING_TRUST };
  for (const r of rows) if (r.source_kind in out) out[r.source_kind as SourceKind] = Number(r.trust);
  return out;
}

export async function getImpacts(): Promise<Record<EventType, number>> {
  const rows = await sql`SELECT event_type, base_impact FROM event_stats`;
  const out = { ...STARTING_IMPACT };
  for (const r of rows) if (r.event_type in out) out[r.event_type as EventType] = Number(r.base_impact);
  return out;
}

export async function activeLessons(): Promise<{ id: number; text: string }[]> {
  const rows = await sql`SELECT id, text FROM lessons WHERE status = 'active' AND expires_on >= CURRENT_DATE ORDER BY id DESC LIMIT 10`;
  return rows.map((r) => ({ id: Number(r.id), text: String(r.text) }));
}

export async function recordAiCall(p: {
  job: string;
  purpose: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}): Promise<number> {
  // Responses may name a version (e.g. "gemini-3.8-flash-001"); match on the longest known prefix.
  const table = env.modelPrices();
  const key = Object.keys(table).sort((a, b) => b.length - a.length).find((k) => p.model.startsWith(k));
  const prices = key ? table[key] : table[env.aiModel()] ?? { input: 1.5, output: 7.5, cacheRead: 0.15 };
  const cost =
    (p.inputTokens * prices.input + p.outputTokens * prices.output + p.cacheReadTokens * prices.cacheRead) / 1_000_000;
  await sql`INSERT INTO ai_calls (job, purpose, model, input_tokens, output_tokens, cache_read_tokens, cost_usd)
            VALUES (${p.job}, ${p.purpose}, ${p.model}, ${p.inputTokens}, ${p.outputTokens}, ${p.cacheReadTokens}, ${cost})`;
  return cost;
}
