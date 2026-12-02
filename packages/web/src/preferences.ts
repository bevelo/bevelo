// `<bevelo-preferences>` for a web-components host: shows `createAttributePreference`
// values on `data-*` attributes so CSS styles by them — global ones on `<html>`,
// the rest on the element itself, which has `display: contents`. Set the
// `preferences` property to the list. For the first paint, render
// `preferencesScript(preferences)` from `@bevelo/core` in a `<script>` as the
// element's first child: it puts every saved value on its attribute as the page
// loads, before this element is defined.
//
// @experimental — the attribute preference is new; the shape may change.

import type { AttributePreference } from "@bevelo/core";

/** `<bevelo-preferences>`: an element that keeps `data-*` attributes in step with a preference list. */
export interface UiPreferencesElement extends HTMLElement {
  preferences: readonly AttributePreference<string>[];
}

const TAG = "bevelo-preferences";

function definePreferencesElements() {
  if (typeof customElements === "undefined" || customElements.get(TAG) !== undefined) {
    return;
  }
  customElements.define(
    TAG,
    class extends HTMLElement {
      #preferences: readonly AttributePreference<string>[] = [];
      #stop: (() => void) | undefined;

      get preferences() {
        return this.#preferences;
      }

      set preferences(list: readonly AttributePreference<string>[]) {
        this.#preferences = list;
        if (this.isConnected) {
          this.#start();
        }
      }

      connectedCallback() {
        this.style.display ||= "contents";
        if (this.#stop === undefined) {
          this.#start();
        }
      }

      disconnectedCallback() {
        this.#stop?.();
        this.#stop = undefined;
      }

      #start() {
        this.#stop?.();
        const list = this.#preferences;
        const write = () => {
          for (const preference of list) {
            const target = preference.global ? document.documentElement : this;
            const text = preference.attributeText(preference.get());
            if (text === null) {
              target.removeAttribute(preference.attribute);
            } else {
              target.setAttribute(preference.attribute, text);
            }
          }
        };
        // Subscribing first reads back what was saved.
        const stops = list.map((preference) => preference.subscribe(write));
        write();
        this.#stop = () => stops.forEach((stop) => stop());
      }
    } satisfies CustomElementConstructor,
  );
}

// Importing this module defines the tag. On a host with no custom-element
// registry it defines nothing, which is what keeps the import safe on a server.
definePreferencesElements();

export { definePreferencesElements };
