import * as core from "@bevelo/core";

/**
 * A component's API table, from its runtime prop schema.
 *
 * Ported from apps/docs/src/lib/reference.ts (the Vite app): a component
 * declares its props as a runtime schema (defineComponent's factory.props),
 * which is the same declaration its TypeScript type is derived from. Reading
 * the schema is the only way this app can produce the table without a
 * TypeScript checker at build time, and a prop cannot be in one and missing
 * from the other.
 */

/** One row of a component's API table. */
export interface ReferenceRow {
  /** The prop name as the schema declares it. */
  readonly name: string;
  /** The runtime kind: boolean, text, number, choice, fn, list or data. */
  readonly kind: string;
  /** The default as one cell of text, or an em dash when the schema gives none. */
  readonly initial: string;
  /** True when nothing stands in for the prop, so it is required in the only sense the contract has. */
  readonly required: boolean;
  /** The closed set of values, for a choice prop. */
  readonly choices: readonly string[] | undefined;
}

/** A prop schema entry, as the factory carries it at runtime. */
interface PropEntry {
  readonly kind?: string;
  readonly default?: unknown;
  readonly choices?: readonly string[];
}

/**
 * The factory exported under a component's name. A component's folder name is
 * kebab-case (the package subpath) while core exports camelCase, and switch is
 * exported as switchControl because switch is reserved.
 */
export function exportNameFor(component: string): string {
  if (component === "switch") {
    return "switchControl";
  }
  return component.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

/** A component's factory or primitive, or undefined when core exports neither. */
function primitiveFor(component: string): {
  readonly props?: Record<string, PropEntry>;
  readonly schema?: Record<string, string | PropEntry>;
  readonly defaults?: Record<string, unknown>;
} | undefined {
  const rec = core as unknown as Record<string, unknown>;
  const camel = component.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
  const prim = rec[camel + "Primitive"];
  if (typeof prim === "function") {
    return prim as {
      readonly schema?: Record<string, string | PropEntry>;
      readonly defaults?: Record<string, unknown>;
    };
  }
  const legacy = rec[exportNameFor(component)];
  return typeof legacy === "function"
    ? (legacy as { readonly props?: Record<string, PropEntry> })
    : undefined;
}

function normalizeKind(raw: string | undefined, hasChoices: boolean): string {
  if (hasChoices) return "choice";
  switch (raw) {
    case "callback":
    case "action":
      return "fn";
    case "string":
    case "id":
    case "key":
      return "text";
    case "value":
      return "data";
    default:
      return raw ?? "unknown";
  }
}

/** The default of a prop as one cell of text. */
function initialOf(value: unknown): string {
  if (value === undefined) {
    return "—";
  }
  if (typeof value === "function") {
    return "function";
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? "[]" : JSON.stringify(value);
  }
  if (typeof value === "object" && value !== null) {
    return "{…}";
  }
  return String(value);
}

/** A component's props, in the order its schema declares them. */
export function referenceRows(component: string): ReferenceRow[] {
  const target = primitiveFor(component);
  if (target === undefined) {
    return [];
  }
  if (target.schema !== undefined) {
    const defaults = target.defaults ?? {};
    return Object.entries(target.schema).map(([name, spec]) => {
      const entry: PropEntry = typeof spec === "string" ? { kind: spec } : spec;
      const def = entry.default !== undefined ? entry.default : defaults[name];
      return {
        name,
        kind: normalizeKind(entry.kind, entry.choices !== undefined),
        initial: initialOf(def),
        required: def === undefined,
        choices: entry.choices,
      };
    });
  }
  const spec = target.props;
  if (spec === undefined) {
    return [];
  }
  return Object.entries(spec).map(([name, entry]) => ({
    name,
    kind: entry.kind ?? "unknown",
    initial: initialOf(entry.default),
    required: entry.default === undefined,
    choices: entry.choices,
  }));
}
