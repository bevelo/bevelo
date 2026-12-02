// Vue bindings for attribute preferences. `Preferences` mirrors each value onto a
// `data-*` attribute (on `<html>` when the preference is global, otherwise on a
// wrapper styled `display: contents`) so stylesheets can key off it before any
// script runs. During SSR the wrapper's first child is the `preferencesScript`
// output, which applies stored values while the document parses. Controls read
// and update a value with `usePreference`.
//
// @experimental — may change in any minor release.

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
 * Mirrors each preference onto its `data-*` attribute. Global preferences land
 * on `<html>`; the others land on this component's `display: contents` wrapper.
 * The server output starts with an inline script that applies stored values
 * while the page parses, so styles are right on first paint; components using
 * `usePreference` pick the stored value up once the app mounts.
 */
const Preferences = defineComponent({
  name: "Preferences",
  props: {
    /** Preferences created with `createAttributePreference`. */
    preferences: {
      type: Array as PropType<readonly AttributePreference<string>[]>,
      required: true,
    },
    /** CSP nonce placed on the inline script. */
    nonce: String,
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    // Start from the initial values so hydration sees the same markup the server sent.
    const values = shallowRef(
      props.preferences.map((preference) => preference.initialValue),
    );
    // Until mount the inline script stays in the tree to match the SSR output; a
    // script element Vue creates on the client would not execute anyway.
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
    // Templates pass a fresh array literal on every render; resubscribe only when an entry differs.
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
          // The inline script may rewrite these before hydration; tell Vue that mismatch is expected.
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
 * Returns a computed ref holding the preference's value: the initial value during
 * SSR and hydration, then the stored value once mounted.
 */
function usePreference<T extends string>(preference: AttributePreference<T>) {
  const state: ShallowRef<T> = shallowRef(preference.initialValue);
  let stop = () => {};
  onMounted(() => {
    // Subscribe before reading so a value stored in between is not missed.
    stop = preference.subscribe((value) => (state.value = value));
    state.value = preference.get();
  });
  onScopeDispose(() => stop());
  return computed(() => state.value);
}

export { Preferences, usePreference };
