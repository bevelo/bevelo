import { definePrimitive } from "@bevelo/core";

export interface ReactionsState {
  readonly picked: readonly string[];
}

export interface ReactionsApi {
  readonly toggle: (value: string) => void;
}

export const reactions = definePrimitive<Record<string, unknown>, ReactionsState, ReactionsApi>({
  name: "reactions",
  state: () => ({ picked: [] }),
  api: ({ get, set }) => ({
    toggle: (value: string) => {
      const { picked } = get();
      set({
        picked: picked.includes(value)
          ? picked.filter((item) => item !== value)
          : [...picked, value],
      });
    },
  }),
  slots: () => ({
    root: {
      tag: "div",
      attrs: () => ({
        "data-slot": "reactions",
      }),
    },
    reaction: {
      tag: "button",
      attrs: (state, _options, address) => {
        const value = address.scope ?? "";
        return {
          type: "button",
          "data-slot": "reactions-reaction",
          "data-value": value,
          "aria-pressed": state.picked.includes(value) ? "true" : "false",
        };
      },
      press: (ctx, _event, address) => {
        if (address.scope) {
          ctx.api.toggle(address.scope);
        }
      },
    },
  }),
});
