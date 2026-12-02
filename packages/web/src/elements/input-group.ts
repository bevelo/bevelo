// <bevelo-input-group> — strict custom element: start and end addons around the
// authored control, and an optional trailing button. Light-DOM children are
// the control (an `<input>` or a `<bevelo-input>`). The button renders when
// `button-label` is set and reports `bevelo-button-click`.
//
// @experimental — the distribution's shape may change in any minor release.

import { inputGroupPrimitive } from "@bevelo/core/primitives/input-group";
import type { Child } from "@bevelo/core";
import { reportEvent } from "../runtime/index";
import { defineStrictElement } from "../strict/element";

export const UiInputGroupElement = defineStrictElement(inputGroupPrimitive, {
  tag: "bevelo-input-group",
  events: {},
  compose: ({ part, slot, options, host }) => {
    const buttonLabel = typeof options.buttonLabel === "string" ? options.buttonLabel : "";
    const button: Child =
      buttonLabel === ""
        ? null
        : {
            tag: "button",
            key: "button-root",
            attrs: {
              type: "button",
              "data-slot": "button",
              disabled: options.buttonDisabled === true || options.disabled === true ? true : undefined,
            },
            on: {
              click: (event: Event) => {
                if (host !== undefined) reportEvent(host, "bevelo-button-click", [event]);
              },
            },
            children: [buttonLabel],
          };
    return [
      part("root", [
        part("addon-start", typeof options.addonStart === "string" ? [options.addonStart] : []),
        part("control", [part("content", slot)]),
        part("addon-end", typeof options.addonEnd === "string" ? [options.addonEnd] : []),
        part("button", [button]),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-input-group": InstanceType<typeof UiInputGroupElement>;
  }
}
