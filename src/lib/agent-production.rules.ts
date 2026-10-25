import { z } from 'zod';

export const deployableKeySchema = z.enum(['orchestrator', 'data', 'evidence', 'coach']);
export type DeployableKey = z.infer<typeof deployableKeySchema>;
export function isDeployableKey(key: unknown): key is DeployableKey {
  return deployableKeySchema.safeParse(key).success;
}

type OutputSchema = { type?: string | string[]; enum?: readonly unknown[]; required?: readonly string[]; properties?: Record<string, OutputSchema>; items?: OutputSchema; additionalProperties?: boolean; minimum?: number; maximum?: number };
/** Check the fixed production contract, not anything supplied by an editable prompt. */
export function matchesProductionSchema(value: unknown, schema: OutputSchema): boolean {
  if (schema.enum && !schema.enum.includes(value)) return false;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (schema.type && !types.includes(type)) return false;
  if (typeof value === 'number' && (!Number.isFinite(value) || (schema.minimum !== undefined && value < schema.minimum) || (schema.maximum !== undefined && value > schema.maximum))) return false;
  if (Array.isArray(value)) return !schema.items || value.every(v => matchesProductionSchema(v, schema.items ?? {}));
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (schema.required?.some(key => !(key in obj))) return false;
    if (schema.additionalProperties === false && Object.keys(obj).some(key => !schema.properties?.[key])) return false;
    return Object.entries(schema.properties ?? {}).every(([key, child]) => !(key in obj) || matchesProductionSchema(obj[key], child));
  }
  return true;
}

/** A rejected custom version is never retried; the permanent backup takes over. */
export async function guardedProductionCall<T>(custom: (() => Promise<T>) | null, builtin: () => Promise<T>, fallback: () => Promise<void>): Promise<T> {
  if (custom) {
    try { return await custom(); } catch { try { await fallback(); } catch { /* Recovery must not depend on telemetry. */ } }
  }
  return builtin();
}