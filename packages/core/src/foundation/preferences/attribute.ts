// A preference that shows itself on a `data-*` attribute, so CSS styles by it
// — `data-view="grid"`, `data-theme="dark"` — and a `Preferences` element in
// each framework that keeps the attribute right: on the element itself for a
// part of the page, on `<html>` for a global one, and from an inline script
// before hydration so the first paint is already correct.
//
// The store underneath is `createPreferences`: plain JSON under the host's
// key, read live so a second tab's write is seen. What this module adds is the
// attribute contract — which attribute, which values it may carry, and what a
// value writes there — plus `preferencesScript`, the pre-paint half the
// element renders on the server.
//
// @experimental

import { createPreferences } from "../storage/preferences";

/**
 * What `createAttributePreference` is given.
 * @experimental
 */
export interface AttributePreferenceOptions<T extends string> {
  /** The storage key; `createPreferences` adds no prefix, so the host names it. */
  readonly key: string;
  /** The attribute the value is written to; has to start with `data-`. */
  readonly attribute: `data-${string}`;
  /** Every value people can choose. A saved value outside the list reads as the default. */
  readonly values: readonly T[];
  /** The value before anything is stored, and what an unreadable payload falls back to. */
  readonly defaultValue: T;
  /**
   * Whether the attribute goes on `<html>`, for a preference the whole page
   * styles by. Otherwise it goes on the `Preferences` element.
   * @default false
   */
  readonly global?: boolean;
  /** The storage to use. Defaults to localStorage, then to memory. */
  readonly area?: Storage;
  /**
   * What a value writes on the attribute. Defaults to the value itself;
   * returning null removes the attribute instead — how a "system" choice
   * leaves `data-theme` off so `prefers-color-scheme` decides.
   */
  readonly encode?: (value: T) => string | null;
}

/**
 * What the pre-paint script needs to know about one preference: which storage
 * to read, under which key, and what each value writes on the attribute.
 * @experimental
 */
export interface AttributePreferenceScript {
  /** "local" or "session" for a Web Storage the script can read; null when the
   * area is anything else, in which case the script writes the default. */
  readonly storage: "local" | "session" | null;
  readonly key: string;
  readonly attribute: string;
  readonly global: boolean;
  /** Each allowed value's attribute text; null removes the attribute. */
  readonly map: Readonly<Record<string, string | null>>;
  /** The attribute text of `defaultValue`, written when nothing valid is stored. */
  readonly fallback: string | null;
}

/**
 * A preference bound to a `data-*` attribute: readable and writable like the
 * store it wraps, plus the attribute contract `Preferences` and
 * `preferencesScript` consume.
 * @experimental
 */
export interface AttributePreference<T extends string = string> {
  readonly attribute: `data-${string}`;
  readonly global: boolean;
  readonly values: readonly T[];
  readonly defaultValue: T;
  /** The value the server and the first client render agree on: the default. */
  readonly initialValue: T;
  /** The current value. */
  get(): T;
  /** Writes a value from `values` and notifies subscribers. Returns whether it changed. */
  set(value: T): void;
  /** Hears every change. Returns the function that stops it. */
  subscribe(listener: (value: T) => void): () => void;
  /** The attribute text a value writes; null removes the attribute. */
  attributeText(value: T): string | null;
  /** The pre-paint script's view of this preference. */
  readonly script: AttributePreferenceScript;
}

const ATTRIBUTE_PATTERN = /^data-[a-z0-9-]+$/;

function webStorage(kind: "local" | "session"): Storage | undefined {
  try {
    return (globalThis as Record<string, unknown>)[kind === "local" ? "localStorage" : "sessionStorage"] as
      | Storage
      | undefined;
  } catch {
    return undefined;
  }
}

/** Which storage the inline script can read before the bundle runs. */
function scriptStorage(area: Storage | undefined): "local" | "session" | null {
  if (area === undefined) {
    return "local";
  }
  if (area === webStorage("session")) {
    return "session";
  }
  if (area === webStorage("local")) {
    return "local";
  }
  return null;
}

/**
 * A remembered value shown on a `data-*` attribute.
 *
 * The value lives in `createPreferences` under `key`; `values` is the closed
 * set the attribute may carry, and `encode` says what each writes — the value
 * itself by default, or nothing for a choice like "system" that means "no
 * attribute". Pass the result to a framework's `Preferences`, which renders
 * `preferencesScript` on the server so the first paint already shows the
 * saved choice.
 * @experimental
 */
export function createAttributePreference<T extends string>(
  options: AttributePreferenceOptions<T>,
): AttributePreference<T> {
  if (!ATTRIBUTE_PATTERN.test(options.attribute)) {
    throw new Error(
      `A preference only shows itself on data-* attributes, not "${options.attribute}".`,
    );
  }
  if (!options.values.includes(options.defaultValue)) {
    throw new Error(`"${options.defaultValue}" isn't one of the preference's values.`);
  }
  const encode = options.encode ?? ((value: T) => value);
  const map: Record<string, string | null> = {};
  for (const value of options.values) {
    map[value] = encode(value);
  }
  const store = createPreferences<T>({
    key: options.key,
    ...(options.area === undefined ? {} : { area: options.area }),
    default: options.defaultValue,
    schema: (value) =>
      typeof value === "string" && (options.values as readonly string[]).includes(value)
        ? (value as T)
        : undefined,
  });
  return {
    attribute: options.attribute,
    global: options.global ?? false,
    values: options.values,
    defaultValue: options.defaultValue,
    initialValue: options.defaultValue,
    get: () => store.get(),
    set(value) {
      if ((options.values as readonly string[]).includes(value)) {
        store.set(value);
      }
    },
    subscribe: (listener) => store.subscribe(listener),
    attributeText: (value) => map[value] ?? null,
    script: {
      storage: scriptStorage(options.area),
      key: options.key,
      attribute: options.attribute,
      global: options.global ?? false,
      map,
      fallback: map[options.defaultValue] ?? null,
    },
  };
}

/** The slice of a preference `preferencesScript` serializes. */
export type AttributePreferenceLike = Pick<
  AttributePreference,
  "script"
>;

/**
 * The inline script a `Preferences` element renders as its first child on the
 * server. As the page loads, before any bundle, it reads each preference's
 * stored value — plain JSON under its key, the format `createPreferences`
 * writes — checks it against the value's attribute text, and sets (or removes)
 * the attribute on `<html>` for a global preference and on the element around
 * the script for the rest. A value outside `values`, or a storage the script
 * cannot read, writes the default instead.
 * @experimental
 */
export function preferencesScript(preferences: readonly AttributePreferenceLike[]): string {
  const list = preferences.map((preference) => preference.script);
  return `(function(p){var t=document.currentScript,e=t&&t.parentElement;for(var j=0;j<p.length;j++){try{var x=p[j],v=null;if(x.storage){try{v=JSON.parse((x.storage==="session"?sessionStorage:localStorage).getItem(x.key))}catch(n){}}var a=typeof v==="string"&&(v in x.map)?x.map[v]:x.fallback,o=x.global?document.documentElement:e;if(o)a===null?o.removeAttribute(x.attribute):o.setAttribute(x.attribute,a)}catch(n){}}})(${JSON.stringify(list)})`;
}
