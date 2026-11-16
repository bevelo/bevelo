// The attribute boundary: what a prop's value looks like as a string, and back.
//
// A custom element has two input channels — markup and script — and only one of
// them is typed. The schema says what a prop *is* (`prop.number`,
// `prop.boolean`, `prop.data<string>`); this module says what its string form
// means, and it is the only place that answer lives, so the generator, the
// property accessors and the server renderer cannot disagree about it.
//
// Why the coercion is declared rather than inferred: TypeScript's types are
// erased, so at runtime `prop.data<number>()` and `prop.data<HTMLElement>()`
// are the same object. A `data` prop with no faithful string form is a
// property, not an attribute; the generator reads the type argument from the
// source and writes one of these four coercions into the element file, which is
// the only place that information survives a build. The rejected alternative is
// coercing every kind as a string — what this adapter did before a generator
// existed — which makes `<ui-progress value="40">` hand the component the
// string "40" for arithmetic it does with a number.
//
// @experimental — the web distribution's shape may change in any minor release.

import type { PropSpec } from "@ui-kit/core";

/** A schema kind, named without importing the schema that holds it. */
export type PropKind = PropSpec<unknown>["kind"];

/** How a prop's value crosses the attribute boundary. */
export type Coercion = "boolean" | "number" | "text" | "list";

/** One coercion's two directions, plus the question the property setter asks. */
export interface Codec {
  /**
   * The prop value an attribute string stands for.
   *
   * `undefined` is "the prop was not given", which is not the same as false or
   * empty: the schema default applies. That is the only mapping under which a
   * `prop.boolean(true)` default is still reachable from markup.
   */
  read(raw: string): unknown;
  /**
   * The attribute string a value stands for, or `null` when the attribute is
   * removed.
   */
  write(value: unknown): string | null;
  /**
   * Whether a value has a faithful string form at all.
   *
   * A value that does not is kept as a property override instead of being
   * stringified into something the reader cannot parse back — an object handed
   * to a text prop stays an object rather than becoming "[object Object]".
   */
  accepts(value: unknown): boolean;
}

const BOOLEAN: Codec = {
  // Presence, not the text: `disabled="false"` still disables, exactly as it
  // does on a native control. A reader who wants the value removed writes no
  // attribute, and the schema default comes back.
  read: () => true,
  write: (value) => (value === true ? "" : null),
  accepts: (value) => typeof value === "boolean",
};

const NUMBER: Codec = {
  // `parseFloat`, not `Number`: a leading number wins and the rest is ignored,
  // so a CSS-shaped value ("12px") still reads as 12, and the empty string is
  // "not given" rather than 0. `Number` would also accept "0x10", which no
  // attribute on a component means.
  read: (raw) => {
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
  },
  write: (value) =>
    typeof value === "number" && Number.isFinite(value) ? String(value) : null,
  accepts: (value) => typeof value === "number" && Number.isFinite(value),
};

const TEXT: Codec = {
  // The string itself, empty included: for a text prop an empty attribute is a
  // value ("no label"), and an attribute the author never wrote is the only
  // "not given".
  read: (raw) => raw,
  write: (value) => (typeof value === "string" ? value : null),
  accepts: (value) => typeof value === "string",
};

const LIST: Codec = {
  // Comma-separated, trimmed, empties dropped — the one string form a list of
  // names can take. A value that contains a comma cannot be written this way,
  // which is why a list prop is a property first and an attribute second.
  read: (raw) =>
    raw
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry !== ""),
  // An empty list removes the attribute rather than writing "": markup has no
  // way to tell "no value" from "empty", and the component's `value` versus
  // `defaultValue` pair is where that distinction belongs, not an attribute.
  write: (value) =>
    Array.isArray(value) && value.length > 0 && value.every((entry) => typeof entry === "string")
      ? value.join(",")
      : null,
  accepts: (value) =>
    Array.isArray(value) && value.every((entry) => typeof entry === "string"),
};

const CODECS: Record<Coercion, Codec> = {
  boolean: BOOLEAN,
  number: NUMBER,
  text: TEXT,
  list: LIST,
};

/** The codec a coercion names. */
export function codecFor(coercion: Coercion): Codec {
  const codec = CODECS[coercion];
  if (codec === undefined) {
    throw new Error(`[ui-kit] "${String(coercion)}" is not a coercion: expected one of ${Object.keys(CODECS).join(", ")}.`);
  }
  return codec;
}

/**
 * The coercion a schema kind implies, for a definition that carries no generated
 * table (a hand-written adapter, or a component generated before its `data`
 * props had a type argument).
 *
 * `data` maps to `text` because that is what the adapter promised before a
 * generator existed, and `list`/`fn` have no string form at all. A generated
 * element passes an explicit table instead, which is what makes
 * `prop.data<number>()` read as a number rather than as the string "40".
 */
export function coercionForKind(kind: PropKind): Coercion | undefined {
  switch (kind) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "text":
    case "choice":
    case "data":
      return "text";
    case "list":
    case "fn":
      return undefined;
  }
}

/** `focusableWhenDisabled` -> `focusable-when-disabled`.
 *
 * One rule, used by the attribute map and the property accessors, so a prop
 * cannot be reachable under one name as an attribute and another as a property.
 */
export function attributeNameFor(propName: string): string {
  return propName.replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase();
}
