import { z } from "zod";

export type ValidationIssue = {
  field: string;
  expected: string;
  received: string;
  code: string;
};

function unwrap(schema: z.core.$ZodType): z.core.$ZodType {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return unwrap(schema.unwrap());
  }
  return schema;
}

function expectedType(schema: z.core.$ZodType): string {
  if (schema instanceof z.ZodNullable)
    return expectedType(schema.unwrap()) + " | null";
  if (schema instanceof z.ZodOptional) return expectedType(schema.unwrap());
  if (schema instanceof z.ZodUnion)
    return schema.options.map((option) => expectedType(option)).join(" | ");
  if (schema instanceof z.ZodISODateTime) return "ISO date-time string";
  if (schema instanceof z.ZodISODate) return "ISO date string";
  if (schema instanceof z.ZodString) return schema.description ?? "string";
  if (schema instanceof z.ZodNumber) return schema.isInt ? "integer" : "number";
  if (schema instanceof z.ZodBoolean) return "boolean";
  if (schema instanceof z.ZodArray) return "array";
  if (schema instanceof z.ZodObject) return "object";
  return "schema value";
}

function receivedType(value: unknown) {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  return Array.isArray(value) ? "array" : typeof value;
}

export function describeSchemaIssues(
  schema: z.core.$ZodType,
  input: unknown,
  issues: z.ZodError["issues"],
): ValidationIssue[] {
  const summary = new Map<string, ValidationIssue>();
  for (const issue of issues) {
    let field = "";
    let node = schema;
    let value = input;
    for (const segment of issue.path) {
      const parent = unwrap(node);
      if (typeof segment === "number" && parent instanceof z.ZodArray) {
        field += "[]";
        node = parent.element;
      } else if (
        typeof segment === "string" &&
        parent instanceof z.ZodObject &&
        Object.hasOwn(parent.shape, segment)
      ) {
        field += field ? "." + segment : segment;
        node = parent.shape[segment];
      } else {
        // Chaves dinâmicas ficam fora do relatório, mesmo em schemas futuros.
        break;
      }
      value =
        value !== null &&
        typeof value === "object" &&
        Object.hasOwn(value, segment)
          ? (value as Record<PropertyKey, unknown>)[segment]
          : undefined;
    }
    const entry = {
      field: field || "$",
      expected: expectedType(node),
      received: receivedType(value),
      code: issue.code,
    };
    summary.set(JSON.stringify(entry), entry);
    if (summary.size === 8) break;
  }
  return [...summary.values()];
}
