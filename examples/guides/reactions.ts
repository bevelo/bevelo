import { definePrimitive } from "@bevelo/core";

const REACTION_KEYS = ["thumbs-up", "heart", "laugh", "celebrate"] as const;

export interface ReactionsState {
  readonly picked: readonly string[];
  readonly focused: string;
  readonly focusRequest: number;
}

export interface ReactionsApi {
  readonly toggle: (value: string) => void;
  readonly focusKey: (value: string) => void;
}

function nextReactionKey(current: string, key: string, rtl: boolean): string | undefined {
  const idx = Math.max(0, REACTION_KEYS.indexOf(current as (typeof REACTION_KEYS)[number]));
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const backward = rtl ? "ArrowRight" : "ArrowLeft";
  if (key === forward) return REACTION_KEYS[(idx + 1) % REACTION_KEYS.length];
  if (key === backward) return REACTION_KEYS[(idx - 1 + REACTION_KEYS.length) % REACTION_KEYS.length];
  if (key === "Home") return REACTION_KEYS[0];
  if (key === "End") return REACTION_KEYS[REACTION_KEYS.length - 1];
  return undefined;
}

export const reactions = definePrimitive<Record<string, unknown>, ReactionsState, ReactionsApi>({
  name: "reactions",
  state: () => ({
    picked: [],
    focused: REACTION_KEYS[0],
    focusRequest: 0,
  }),
  api: ({ get, set }) => ({
    toggle: (value: string) => {
      const { picked } = get();
      set({
        picked: picked.includes(value)
          ? picked.filter((item) => item !== value)
          : [...picked, value],
      });
    },
    focusKey: (value: string) => {
      set({ focused: value, focusRequest: get().focusRequest + 1 });
    },
  }),
  slots: () => ({
    root: {
      tag: "div",
      role: "toolbar",
      attrs: () => ({
        role: "toolbar",
        "data-slot": "reactions",
      }),
      bind: (el, ctx) => {
        let lastRequest = ctx.get().focusRequest;
        const sync = (): void => {
          const state = ctx.get();
          if (state.focusRequest === lastRequest || !el.isConnected) return;
          const target = el.querySelector<HTMLElement>(
            `[data-slot="reactions-reaction"][data-value="${state.focused}"]`,
          );
          if (target) {
            lastRequest = state.focusRequest;
            target.focus();
          }
        };
        const offSub = ctx.subscribe(sync);
        const offCommit = ctx.onCommit?.(sync);
        return () => {
          offSub();
          offCommit?.();
        };
      },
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
          tabindex: value === state.focused ? 0 : -1,
        };
      },
      press: (ctx, _event, address) => {
        if (address.scope) {
          ctx.api.toggle(address.scope);
        }
      },
      on: (state, _options, ctx, address) => ({
        keydown: (event) => {
          const kb = event as KeyboardEvent;
          const targetEl = kb.currentTarget instanceof Element ? kb.currentTarget : null;
          const rtl = targetEl?.closest("[dir]")?.getAttribute("dir")?.toLowerCase() === "rtl";
          const current = address.scope ?? state.focused;
          const next = nextReactionKey(current, kb.key, rtl);
          if (next === undefined) return;
          kb.preventDefault();
          ctx.api.focusKey(next);
        },
      }),
    },
  }),
});
