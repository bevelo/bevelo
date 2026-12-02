// User preferences in React.
//
// Core supplies the storage (`createPreferences`, `memoryStorage`) and the
// preference objects (`createAttributePreference`, `createPreference`); this
// module re-exports them and adds two React pieces. `<Preferences>` mirrors each
// value onto its `data-*` attribute (on `<html>` when the preference is global,
// otherwise on its own wrapper) and, during a server render, emits the
// `preferencesScript` that applies stored values before the page paints.
// `usePreference` subscribes a component to one value.
//
// @experimental — may change in any minor release.

import {
  createAttributePreference,
  createPreference,
  preferencesScript,
  type AttributePreference,
  type AttributePreferenceLike,
  type AttributePreferenceOptions,
  type AttributePreferenceScript,
  type Preference,
} from "@bevelo/core";
import { createPreferences, memoryStorage } from "@bevelo/core/foundation/storage";
import type { PreferencesOptions } from "@bevelo/core/foundation/storage";
import * as React from "react";
import { mergeRefs } from "./primitive";

export {
  createAttributePreference,
  createPreference,
  createPreferences,
  memoryStorage,
  preferencesScript,
};
export type {
  AttributePreference,
  AttributePreferenceLike,
  AttributePreferenceOptions,
  AttributePreferenceScript,
  Preference,
  PreferencesOptions,
};

type AnyPreference = AttributePreference<string> | Preference<string>;

function prefValue(preference: AnyPreference): string {
  const val = preference.get();
  return typeof val === "string" ? val : val.value;
}

function prefInitial(preference: AnyPreference): string {
  return "initialValue" in preference ? preference.initialValue : preference.initialState.value;
}

/** Props of `Preferences`. */
export interface PreferencesProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  /** What to mirror onto attributes: values made by `createAttributePreference` or `createPreference`. */
  preferences: readonly AnyPreference[];
  /** CSP nonce copied onto the inline bootstrap script. */
  nonce?: string;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}

const noSubscribe = () => () => {};

// Keeps the previous array identity while its entries are identical, so a list
// written inline in JSX does not trigger a fresh subscription on every render.
function useStable(preferences: readonly AnyPreference[]) {
  const previous = React.useRef(preferences);
  const same =
    previous.current.length === preferences.length &&
    previous.current.every((preference, index) => preference === preferences[index]);
  if (!same) {
    previous.current = preferences;
  }
  return previous.current;
}

// Writes each preference's live value (not the rendered one, which during
// hydration still matches the server) onto its target. The wrapper is written
// as well as `<html>`: React does not reconcile an attribute the bootstrap script
// changed, so after a cancelled restore only this write corrects it.
function show(list: readonly AnyPreference[], element: HTMLElement | null) {
  for (const preference of list) {
    const target = preference.global ? document.documentElement : element;
    const text = preference.attributeText(prefValue(preference));
    if (text === null) {
      target?.removeAttribute(preference.attribute);
    } else {
      target?.setAttribute(preference.attribute, text);
    }
  }
}

/**
 * Mirrors preference values onto `data-*` attributes so stylesheets can select
 * on them from the very first paint. Global preferences go on `<html>`; the
 * others go on this component's wrapper, a `display: contents` div. A server
 * render prepends an inline script that applies stored values while the
 * document is still loading; components reading values via `usePreference`
 * pick them up once hydration finishes.
 * @experimental
 */
export function Preferences({
  preferences,
  nonce,
  children,
  style,
  ref,
  ...props
}: PreferencesProps) {
  const list = useStable(preferences);
  const element = React.useRef<HTMLDivElement | null>(null);
  // The script only belongs in server HTML: browsers ignore a <script> React
  // creates on the client, so a client-only mount skips it.
  const fromServer = React.useSyncExternalStore(noSubscribe, () => false, () => true);
  const subscribe = React.useCallback(
    (listener: () => void) => {
      const stops = list.map((preference) => preference.subscribe(() => listener()));
      return () => stops.forEach((stop) => stop());
    },
    [list],
  );
  // Serialised to a string so useSyncExternalStore sees a stable snapshot
  // between real changes.
  const values = React.useSyncExternalStore(
    subscribe,
    () => JSON.stringify(list.map((preference) => prefValue(preference))),
    () => JSON.stringify(list.map((preference) => prefInitial(preference))),
  );
  // The layout effect covers mounts where the script never ran (for example a
  // layout re-creating `<html>` during client navigation); the passive effect
  // repeats the write after subscriptions have loaded stored values.
  React.useLayoutEffect(() => show(list, element.current), [list, values]);
  React.useEffect(() => show(list, element.current), [list, values]);
  const shown = JSON.parse(values) as string[];
  const attributes: Record<string, string> = {};
  list.forEach((preference, index) => {
    if (!preference.global) {
      const text = preference.attributeText(shown[index] ?? prefInitial(preference));
      if (text !== null) {
        attributes[preference.attribute] = text;
      }
    }
  });
  const scriptPrefs = list.filter((p): p is AttributePreference<string> => "script" in p);
  return (
    // Hydration warnings are suppressed: the bootstrap script may already have rewritten these attributes.
    <div
      data-slot="preferences"
      {...attributes}
      {...props}
      ref={mergeRefs(element, ref ?? null) as React.Ref<HTMLDivElement>}
      style={{ display: "contents", ...style }}
      suppressHydrationWarning
    >
      {fromServer && scriptPrefs.length > 0 ? (
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: preferencesScript(scriptPrefs) }}
        />
      ) : null}
      {children}
    </div>
  );
}

/**
 * Subscribes to one preference. Returns its initial value during server render
 * and hydration, then the stored value.
 * @experimental
 */
export function usePreference<T extends string>(preference: AttributePreference<T>): T;
export function usePreference<T extends string>(preference: Preference<T>): { readonly value: T };
export function usePreference<T extends string>(
  preference: AttributePreference<T> | Preference<T>,
): T | { readonly value: T } {
  const subscribe = React.useCallback(
    (listener: () => void) => preference.subscribe(() => listener()),
    [preference],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => preference.get(),
    () => ("initialValue" in preference ? preference.initialValue : preference.initialState),
  );
}
