// <bevelo-rating> — strict custom element: a row of stars, with halves when
// `allow-half` is set. Read-only stars render as spans. Form-associated: the
// value is submitted under the host's `name`.
//
// @stable — follows semver.

import { ratingPrimitive } from "@bevelo/core/primitives/rating";
import type { PrimitiveRatingApi } from "@bevelo/core/primitives/rating";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";
import type { StrictTreeChild } from "../strict/element";

const starClones = new WeakMap<HTMLElement, Node[][]>();

/**
 * One star's copy of the host's `slot="star"` children. Every star shows the
 * same content and a node has one parent, so each star gets its own clones,
 * kept per host so a render reuses them instead of replacing the star's DOM.
 */
function starContent(host: HTMLElement, glyph: readonly Node[], index: number): Node[] {
  let perStar = starClones.get(host);
  if (perStar === undefined) {
    perStar = [];
    starClones.set(host, perStar);
  }
  let clones = perStar[index];
  if (clones === undefined) {
    clones = glyph.map((node) => {
      const copy = node.cloneNode(true);
      if (copy instanceof Element) copy.removeAttribute("slot");
      return copy;
    });
    perStar[index] = clones;
  }
  return clones;
}

export const UiRatingElement = defineStrictElement(ratingPrimitive, {
  tag: "bevelo-rating",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  extendApi: (api: PrimitiveRatingApi, host) => ({
    get value() {
      return api.value;
    },
    get previewed() {
      return api.previewed;
    },
    setValue: (next: number | null) => api.setValue(next ?? 0),
    preview: (index: number | null) => api.preview(index),
    getValue: () => api.value,
    focus: () => host.querySelector<HTMLElement>("[role='slider']")?.focus(),
  }),
  compose: ({ part, instance, host, slotted }) => {
    const glyph = slotted("star");
    const state = instance.get() as { readOnly?: boolean };
    const options = instance.options() as { max?: number; readOnly?: boolean };
    const stars: StrictTreeChild[] = [];
    for (let index = 0; index < (options.max ?? 5); index += 1) {
      stars.push(part("star", glyph.length > 0 && host !== undefined ? starContent(host, glyph, index) : ["★"], { ...(options.readOnly === true || state.readOnly === true ? { tag: "span" as const } : {}) }, { index }));
    }
    return [part("root", stars)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-rating": InstanceType<typeof UiRatingElement>;
  }
}
