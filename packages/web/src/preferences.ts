// `<bevelo-preferences>`: a custom element that writes each
// `createAttributePreference` value to a `data-*` attribute for stylesheets to
// match. Global preferences go on `<html>`, others on the element, which renders
// with `display: contents`. Assign the list to the `preferences` property. To
// avoid a flash of defaults, emit `preferencesScript(preferences)` from
// `@bevelo/core` inside a `<script>` as the element's first child; that script
// applies stored values during page load, before the element is upgraded.
//
// @experimental — may change in any minor release.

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
        // Subscribe first: subscribing loads each stored value before the first write.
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
