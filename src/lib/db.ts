import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { env } from "./env";

let client: NeonQueryFunction<false, false> | null = null;

/** Tagged-template SQL client for Neon. Usage: await sql`SELECT * FROM trades WHERE id = ${id}` */
export function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  if (!client) client = neon(env.databaseUrl());
  return client(strings, ...values) as Promise<Record<string, any>[]>;
}

/** Parameterised query with $1, $2 placeholders, for dynamically built statements. */
export function query(text: string, params: unknown[] = []) {
  if (!client) client = neon(env.databaseUrl());
  return client.query(text, params) as Promise<Record<string, any>[]>;
}

export const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);
