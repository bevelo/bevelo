// Prop schemas: one declaration for runtime option routing, Web reflection,
// and TypeScript types.
//
// @stable — follows semver.

/** Runtime kinds a primitive option or slot prop can declare. */
export type PropKind =
  | "boolean"
  | "string"
  | "number"
  | "list"
  | "value"
  | "callback"
  | "action"
  | "id"
  | "key";

/** Full descriptor for a slot prop, optionally inherited from a parent item. */
export interface PropSpecObject {
  readonly kind: PropKind;
  readonly from?: "item";
  readonly required?: boolean;
}

/** A prop schema entry: either the bare kind or its full descriptor. */
export type PropSpec = PropKind | PropSpecObject;

/** Mapping from option/prop name to its runtime kind descriptor. */
export type PropSchema<T extends object = Record<string, unknown>> = {
  readonly [K in keyof T]-?: PropSpec;
};

/** Extract the runtime `PropKind` from a shorthand or object descriptor. */
export function propKindOf(spec: PropSpec): PropKind {
  return typeof spec === "string" ? spec : spec.kind;
}

/** Collect all declared option/prop names from a schema object. */
export function schemaOptionNames(schema: Record<string, PropSpec> | undefined): string[] {
  if (schema === undefined) {
    return [];
  }
  return Object.keys(schema);
}
