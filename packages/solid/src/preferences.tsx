// `Preferences` for a Solid host: shows `createAttributePreference` values on
// `data-*` attributes so CSS styles by them from the first paint — global ones
// on `<html>`, the rest on its own `display: contents` element. On the server
// it renders one inline script (`preferencesScript`) as its first child, which
// puts every saved value on its attribute as the page loads, before hydration.
// `usePreference` is the accessor a control reads and writes through.
//
// @experimental — the attribute preference is new; the shape may change.

import {
  preferencesScript,
  type AttributePreference,
} from "@bevelo/core";
import { isServer } from "solid-js/web";
import {
  createEffect,
  createSignal,
  type JSX,
} from "solid-js";

function writeAttributes(
  list: readonly AttributePreference<string>[],
  element: HTMLElement | undefined,
) {
  for (const preference of list) {
    const target = preference.global ? document.documentElement : element;
    const text = preference.attributeText(preference.get());
    if (text === null) {
      target?.removeAttribute(preference.attribute);
    } else {
      target?.setAttribute(preference.attribute, text);
    }
  }
}

/** Props of `Preferences`. */
export interface PreferencesProps extends JSX.HTMLAttributes<HTMLDivElement> {
  /** The preferences to show, from `createAttributePreference`. */
  preferences: readonly AttributePreference<string>[];
  /** The nonce your Content Security Policy gives inline scripts. */
  nonce?: string;
  children?: JSX.Element;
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
export function Preferences(props: PreferencesProps) {
  let { preferences, nonce, children, ...rest } = props;
  let element: HTMLDivElement | undefined;
  // The server renders the defaults. In the browser the effect below writes
  // them, never the template, since hydrating it would put the server's
  // values back over the ones the script put there.
  const server = () => {
    const shown: Record<string, string> = {};
    if (isServer) {
      for (const preference of preferences) {
        if (!preference.global) {
          const text = preference.attributeText(preference.initialValue);
          if (text !== null) {
            shown[preference.attribute] = text;
          }
        }
      }
    }
    return shown;
  };
  const [mounted, setMounted] = createSignal(false);
  createEffect(() => {
    const list = preferences;
    const write = () => writeAttributes(list, element);
    // Subscribing first reads back what was saved.
    const stops = list.map((preference) => preference.subscribe(write));
    write();
    setMounted(true);
    return () => stops.forEach((stop) => stop());
  });
  return (
    <div
      {...rest}
      {...server()}
      data-slot="preferences"
      style={{ display: "contents" }}
      ref={(el: HTMLDivElement) => (element = el)}
    >
      {mounted() ? null : (
        <script
          nonce={nonce}
          innerHTML={preferencesScript(preferences)}
        />
      )}
      {children}
    </div>
  );
}

/**
 * A preference's current value as an accessor — the server's until mounted,
 * the saved one right after — for a control that reads and writes it.
 * @experimental
 */
export function usePreference<T extends string>(preference: AttributePreference<T>) {
  const [state, setState] = createSignal<T>(preference.initialValue);
  createEffect(() => {
    // Subscribing first reads back what was saved.
    const stop = preference.subscribe((value) => setState(() => value));
    setState(() => preference.get());
    return stop;
  });
  return state;
}
