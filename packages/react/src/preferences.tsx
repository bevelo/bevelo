// Preferences for a React host, in two halves that share one name on purpose.
//
// `createPreferences`/`memoryStorage` are the store: one value, remembered
// across reloads. `createAttributePreference` (from core) binds a value to a
// `data-*` attribute; `Preferences` is the element that keeps the attribute
// right — on itself for a part of the page, on `<html>` for a global one — and
// renders `preferencesScript` on the server so the first paint already shows
// the saved choice. `usePreference` is the hook a control reads and writes
// through.
//
// @experimental — the attribute preference is new; the shape may change.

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
  /** The preferences to show, from `createAttributePreference` or `createPreference`. */
  preferences: readonly AnyPreference[];
  /** The nonce your Content Security Policy gives inline scripts. */
  nonce?: string;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}

const noSubscribe = () => () => {};

// The same array while every entry in it is, so an inline list doesn't resubscribe each render.
function useStable(preferences: readonly AnyPreference[]) {
  const ref = React.useRef(preferences);
  const same =
    ref.current.length === preferences.length &&
    ref.current.every((preference, index) => preference === preferences[index]);
  if (!same) {
    ref.current = preferences;
  }
  return ref.current;
}

// The current values, not the render's, which right after hydration are the
// server's. Its own element too: a restore that a subscriber cancels leaves
// the render's value, and React won't touch the attribute the script set.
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
 * Shows preferences on `data-*` attributes, so CSS styles by them from the
 * first paint: global ones on `<html>`, the rest on its own element, which has
 * `display: contents`. On the server it renders one inline script as its first
 * child, which puts every saved value on its attribute as the page loads,
 * before hydration. Content that reads a preference, through `usePreference`,
 * catches up after hydration.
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
  // True on the server and while hydrating, when the script is in the HTML. A
  // client-only render leaves it out, since the browser never runs a script React inserts.
  const fromServer = React.useSyncExternalStore(noSubscribe, () => false, () => true);
  const subscribe = React.useCallback(
    (listener: () => void) => {
      const stops = list.map((preference) => preference.subscribe(() => listener()));
      return () => stops.forEach((stop) => stop());
    },
    [list],
  );
  // One string, so the snapshot compares equal until a value changes.
  const values = React.useSyncExternalStore(
    subscribe,
    () => JSON.stringify(list.map((preference) => prefValue(preference))),
    () => JSON.stringify(list.map((preference) => prefInitial(preference))),
  );
  // Before paint, where no script ran, like a root layout that mounts `<html>`
  // again on a client navigation, and again once subscribing reads saved values.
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
    // The script changes these attributes before hydration, so they may differ from the server's HTML.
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
 * A preference's current value — the server's while hydrating, the saved one
 * right after — for a control that reads and writes it.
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
