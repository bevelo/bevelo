/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { exploreModel } from "../../../scripts/lib/verify-kit";
import { createRovingFocus } from "../src/index";

afterEach(() => {
  document.body.innerHTML = "";
});

type RovingAction =
  | { readonly type: "toggleDisabled"; readonly index: 0 | 1 }
  | { readonly type: "toggleHidden"; readonly index: 1 | 2 }
  | { readonly type: "focus"; readonly index: 0 | 2 }
  | { readonly type: "refresh" }
  | { readonly type: "key"; readonly key: "ArrowRight" | "ArrowLeft" | "Home" | "End" }
  | { readonly type: "stop" }
  | { readonly type: "destroy" };

interface RovingSnapshot {
  readonly trace: readonly RovingAction[];
  readonly disabledMask: number;
  readonly hiddenMask: number;
  readonly tabIndices: readonly (string | null)[];
  readonly activeIndex: number;
  readonly stopped: boolean;
  readonly destroyed: boolean;
  readonly synced: boolean;
}

const ITEM_COUNT = 4;

function runTrace(
  trace: readonly RovingAction[],
  focusableWhenDisabled: boolean,
): Omit<RovingSnapshot, "trace"> {
  document.body.innerHTML = "";
  const container = document.createElement("div");
  const items: HTMLButtonElement[] = [];
  for (let i = 0; i < ITEM_COUNT; i += 1) {
    const btn = document.createElement("button");
    btn.textContent = `item-${i}`;
    container.append(btn);
    items.push(btn);
  }
  document.body.append(container);

  const roving = createRovingFocus(container, {
    orientation: "horizontal",
    loop: true,
    focusableWhenDisabled,
  });

  let stopped = false;
  let destroyed = false;
  let synced = true;

  try {
    for (const action of trace) {
      switch (action.type) {
        case "toggleDisabled": {
          const item = items[action.index]!;
          if (item.hasAttribute("disabled")) {
            item.removeAttribute("disabled");
          } else {
            item.setAttribute("disabled", "");
          }
          if (!destroyed) {
            synced = false;
          }
          break;
        }
        case "toggleHidden": {
          const item = items[action.index]!;
          item.hidden = !item.hidden;
          if (!destroyed) {
            synced = false;
          }
          break;
        }
        case "focus": {
          roving.focus(action.index);
          break;
        }
        case "refresh": {
          roving.refresh();
          if (!destroyed) {
            synced = true;
          }
          break;
        }
        case "key": {
          const target =
            (document.activeElement instanceof Element && container.contains(document.activeElement)
              ? document.activeElement
              : items.find((item) => item.getAttribute("tabindex") === "0")) ?? container;
          target.dispatchEvent(
            new KeyboardEvent("keydown", { key: action.key, bubbles: true, cancelable: true }),
          );
          if (!destroyed && !stopped) {
            // A move that landed on an enabled item re-establishes the tab stop.
            const zero = items.find((item) => item.getAttribute("tabindex") === "0");
            const isItemSkipped = (el: HTMLButtonElement): boolean =>
              el.hidden || (!focusableWhenDisabled && el.hasAttribute("disabled"));
            if (zero !== undefined && !isItemSkipped(zero)) {
              synced = true;
            }
          }
          break;
        }
        case "stop": {
          roving.stop();
          stopped = true;
          break;
        }
        case "destroy": {
          roving.destroy();
          stopped = true;
          destroyed = true;
          synced = true;
          break;
        }
      }
    }

    let disabledMask = 0;
    let hiddenMask = 0;
    const tabIndices: (string | null)[] = [];
    for (let i = 0; i < ITEM_COUNT; i += 1) {
      const item = items[i]!;
      if (item.hasAttribute("disabled")) disabledMask |= 1 << i;
      if (item.hidden) hiddenMask |= 1 << i;
      tabIndices.push(item.getAttribute("tabindex"));
    }
    const activeIndex =
      document.activeElement instanceof HTMLButtonElement
        ? items.indexOf(document.activeElement)
        : -1;

    return {
      disabledMask,
      hiddenMask,
      tabIndices,
      activeIndex,
      stopped,
      destroyed,
      synced,
    };
  } finally {
    roving.destroy();
    document.body.innerHTML = "";
  }
}

const ALL_ACTIONS: readonly RovingAction[] = [
  { type: "toggleDisabled", index: 0 },
  { type: "toggleDisabled", index: 1 },
  { type: "toggleHidden", index: 1 },
  { type: "toggleHidden", index: 2 },
  { type: "focus", index: 0 },
  { type: "focus", index: 2 },
  { type: "refresh" },
  { type: "key", key: "ArrowRight" },
  { type: "key", key: "ArrowLeft" },
  { type: "key", key: "Home" },
  { type: "key", key: "End" },
  { type: "stop" },
  { type: "destroy" },
];

function checkRovingModel(focusableWhenDisabled: boolean) {
  return exploreModel<RovingSnapshot, RovingAction>({
    initial: () => ({
      trace: [],
      ...runTrace([], focusableWhenDisabled),
    }),
    key: (s) =>
      `${s.disabledMask}|${s.hiddenMask}|${s.tabIndices.join(",")}|${s.activeIndex}|${s.stopped ? 1 : 0}|${s.destroyed ? 1 : 0}|${s.synced ? 1 : 0}`,
    actions: (s) => {
      if (s.destroyed) {
        return [
          { type: "focus", index: 0 },
          { type: "refresh" },
          { type: "key", key: "ArrowRight" },
        ];
      }
      if (s.stopped) {
        return ALL_ACTIONS.filter((a) => a.type !== "stop");
      }
      return ALL_ACTIONS;
    },
    step: (s, action) => {
      const nextTrace = [...s.trace, action];
      return {
        trace: nextTrace,
        ...runTrace(nextTrace, focusableWhenDisabled),
      };
    },
    maxDepth: 4,
    maxStates: 2500,
    invariants: [
      {
        name: "at-most-one-tab-stop",
        check(state) {
          const zeros = state.tabIndices.filter((v) => v === "0").length;
          return zeros <= 1 || `expected <= 1 tabindex="0", got ${zeros}`;
        },
      },
      {
        name: "synced-tab-stop-is-enabled-and-visible",
        check(state) {
          if (state.destroyed || !state.synced) return true;
          let enabledCount = 0;
          for (let i = 0; i < ITEM_COUNT; i += 1) {
            const hidden = ((state.hiddenMask >> i) & 1) === 1;
            const disabled = ((state.disabledMask >> i) & 1) === 1;
            if (!hidden && (focusableWhenDisabled || !disabled)) {
              enabledCount += 1;
            }
          }
          const zeroIndex = state.tabIndices.indexOf("0");
          if (enabledCount === 0) {
            return zeroIndex === -1 || `expected no tab stop when all items skipped, got index ${zeroIndex}`;
          }
          if (zeroIndex === -1) {
            return "expected exactly one tab stop when enabled items exist";
          }
          const zeroHidden = ((state.hiddenMask >> zeroIndex) & 1) === 1;
          const zeroDisabled = ((state.disabledMask >> zeroIndex) & 1) === 1;
          if (zeroHidden) {
            return `tab stop landed on hidden item ${zeroIndex}`;
          }
          if (!focusableWhenDisabled && zeroDisabled) {
            return `tab stop landed on disabled item ${zeroIndex}`;
          }
          return true;
        },
      },
      {
        name: "destroy-removes-tabindex-and-stays-inert",
        check(state, prev) {
          if (!state.destroyed) return true;
          const anyTabIndex = state.tabIndices.some((v) => v !== null);
          if (anyTabIndex) {
            return `expected all tabindex attributes removed after destroy, got ${state.tabIndices.join(",")}`;
          }
          if (prev?.destroyed && state.activeIndex !== prev.activeIndex) {
            return "destroyed engine moved focus";
          }
          return true;
        },
      },
      {
        name: "stop-ignores-key-events",
        check(state, prev, action) {
          if (prev === undefined || !prev.stopped || prev.destroyed) return true;
          if (action?.type === "key") {
            if (
              state.tabIndices.join(",") !== prev.tabIndices.join(",") ||
              state.activeIndex !== prev.activeIndex
            ) {
              return "stopped engine handled a key event";
            }
          }
          return true;
        },
      },
    ],
  });
}

describe("@bevelo/dom state-space invariants", () => {
  it("explores createRovingFocus with focusableWhenDisabled: false", () => {
    const result = checkRovingModel(false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBeGreaterThan(50);
    }
  }, 30_000);

  it("explores createRovingFocus with focusableWhenDisabled: true", () => {
    const result = checkRovingModel(true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBeGreaterThan(50);
    }
  }, 30_000);
});
