// <bevelo-rating> — strict custom element: a row of stars, with halves when
// `allow-half` is set. Read-only stars render as spans. Form-associated: the
// value is submitted under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { ratingPrimitive } from "@bevelo/core/primitives/rating";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiRatingElement = defineStrictElement(ratingPrimitive, {
  tag: "bevelo-rating",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, instance }) => {
    const state = instance.get() as { readOnly?: boolean };
    const options = instance.options() as { max?: number; readOnly?: boolean };
    const stars: Child[] = [];
    for (let index = 0; index < (options.max ?? 5); index += 1) {
      stars.push(part("star", ["★"], options.readOnly === true || state.readOnly === true ? { tag: "span" } : {}, { index }));
    }
    return [part("root", stars)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-rating": InstanceType<typeof UiRatingElement>;
  }
}
