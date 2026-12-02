// `Preferences` for a Vue host: shows `createAttributePreference` values on
// `data-*` attributes so CSS styles by them from the first paint — global ones
// on `<html>`, the rest on its own `display: contents` element. On the server
// it renders one inline script (`preferencesScript`) as its first child, which
// puts every saved value on its attribute as the page loads, before hydration.
// `usePreference` is the composable a control reads and writes through.
//
// @experimental — the attribute preference is new; the shape may change.

import {
  preferencesScript,
  type AttributePreference,
} from "@bevelo/core";
import {
  computed,
  defineComponent,
  h,
  onMounted,
  onScopeDispose,
  shallowRef,
  watch,
  type PropType,
  type ShallowRef,
  type SlotsType,
  type VNode,
} from "vue";

function attributeText(preference: AttributePreference<string>, value: string) {
  return preference.attributeText(value);
}

function writeAttributes(
  list: readonly AttributePreference<string>[],
  element: HTMLElement | undefined,
) {
  for (const preference of list) {
    const target = preference.global ? document.documentElement : element;
    const text = attributeText(preference, preference.get());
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
const Preferences = defineComponent({
  name: "Preferences",
  props: {
    /** The preferences to show, from `createAttributePreference`. */
    preferences: {
      type: Array as PropType<readonly AttributePreference<string>[]>,
      required: true,
    },
    /** The nonce your Content Security Policy gives inline scripts. */
    nonce: String,
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    // The server's values until mounted, so the first client render matches it.
    const values = shallowRef(
      props.preferences.map((preference) => preference.initialValue),
    );
    // The script is in the server's HTML until then. A client-only render
    // drops it right away, and the browser never runs a script Vue inserts.
    const mounted = shallowRef(false);
    const element = shallowRef<HTMLElement>();
    let stop = () => {};
    const follow = (list: readonly AttributePreference<string>[]) => {
      stop();
      const read = () => {
        values.value = list.map((preference) => preference.get());
        writeAttributes(list, element.value);
      };
      const stops = list.map((preference) => preference.subscribe(read));
      read();
      stop = () => stops.forEach((each) => each());
    };
    onMounted(() => {
      mounted.value = true;
      follow(props.preferences);
    });
    // A template's inline list is a new array each render, so only a different preference starts over.
    watch(
      () => props.preferences,
      (list, previous) => {
        const same =
          list.length === previous.length &&
          list.every((preference, index) => preference === previous[index]);
        if (mounted.value && !same) {
          follow(list);
        }
      },
    );
    onScopeDispose(() => stop());
    const attributes = computed(() => {
      const shown: Record<string, string> = {};
      props.preferences.forEach((preference, index) => {
        if (!preference.global) {
          const text = attributeText(
            preference,
            values.value[index] ?? preference.initialValue,
          );
          if (text !== null) {
            shown[preference.attribute] = text;
          }
        }
      });
      return shown;
    });
    return () =>
      h(
        "div",
        {
          "data-slot": "preferences",
          ref: element,
          ...attributes.value,
          // The script changes these attributes before hydration, so they may differ from the server's HTML.
          "data-allow-mismatch": "attribute",
          style: { display: "contents" },
        },
        [
          mounted.value
            ? null
            : h("script", {
                nonce: props.nonce,
                innerHTML: preferencesScript(props.preferences),
              }),
          slots.default?.(),
        ],
      );
  },
});

/**
 * A preference's current value as a computed ref — the server's until mounted,
 * the saved one right after — for a control that reads and writes it.
 * @experimental
 */
function usePreference<T extends string>(preference: AttributePreference<T>) {
  const state: ShallowRef<T> = shallowRef(preference.initialValue);
  let stop = () => {};
  onMounted(() => {
    // Subscribing first reads back what was saved.
    stop = preference.subscribe((value) => (state.value = value));
    state.value = preference.get();
  });
  onScopeDispose(() => stop());
  return computed(() => state.value);
}

export { Preferences, usePreference };
