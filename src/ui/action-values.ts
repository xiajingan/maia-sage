import type { GetWorkPluginResponse } from "maia-mud-client";
type Input =
  GetWorkPluginResponse["actions"][number]["definition"]["inputs"][string];
export type Value = NonNullable<Input["default"]>;
export type Shape = Pick<Input, "items" | "fields"> & { type: string };
export const composite = (type: string) =>
  type === "array" || type === "object";
export function initial(type: string): Value {
  if (type === "array") return [];
  if (type === "object") return {};
  return type === "boolean" ? false : type === "string" ? "" : 0;
}
export function accepts(shape: Shape, value: unknown): boolean {
  if (shape.type === "array")
    return (
      !!shape.items &&
      Array.isArray(value) &&
      value.length <= 32 &&
      value.every((v) => accepts(shape.items!, v))
    );
  if (shape.type === "object") {
    if (
      !shape.fields ||
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    )
      return false;
    return (
      Object.keys(value).every((key) => Object.hasOwn(shape.fields!, key)) &&
      Object.entries(shape.fields).every(([k, f]) =>
        Object.hasOwn(value, k)
          ? accepts(f, (value as Record<string, unknown>)[k])
          : !f.required,
      )
    );
  }
  return shape.type === "integer"
    ? Number.isSafeInteger(value)
    : shape.type === "number"
      ? Number.isFinite(value)
      : typeof value === shape.type;
}
export function shapeMatches(a: Shape, b: Shape) {
  if (a.type !== b.type) return false;
  if (a.type === "array") return a.items?.type === b.items?.type;
  if (a.type === "object")
    return (
      Object.keys(a.fields ?? {}).length ===
        Object.keys(b.fields ?? {}).length &&
      Object.entries(a.fields ?? {}).every(
        ([k, v]) =>
          b.fields?.[k]?.type === v.type &&
          b.fields[k]!.required === v.required,
      )
    );
  return true;
}
export function structure(shape: Shape) {
  if (shape.type === "array" && shape.items)
    return { items: { ...shape.items } };
  if (shape.type === "object" && shape.fields)
    return {
      fields: Object.fromEntries(
        Object.entries(shape.fields).map(([key, f]) => [key, { ...f }]),
      ),
    };
  return {};
}
