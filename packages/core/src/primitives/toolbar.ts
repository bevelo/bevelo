// A toolbar on the headless kernel: one labelled row of actions, one tab stop.
//
// A toolbar is a roving group, not a list of tabs: nothing is selected, so the
// primitive owns no selection — only the tab stop and the activation report. The
// keyboard contract (one tab stop, arrows move, Home/End jump) is ./roving-core's,
// which mirrors `../engines/roving` so the view-based component Vue, Svelte and
// Web still mount and this primitive cannot drift.
//
// The reference's toolbar is more than buttons: a divider between groups, a group
// that can be disabled as one, a text field and a link. They are entries of the
// same list here rather than six components, because they all share the one thing
// that makes a toolbar a toolbar — the single tab stop and the arrows that move
// it. Each entry is a discriminated union member, so an entry that is an input
// cannot also be a link, and the parts switch on `kind`.
//
// Addressing. Items are nested (a group holds items), so `part(name, { scope })`
// uses the item's own `value` — the stable key the component already treats as
// unique — rather than a flat index, and the primitive finds the node in the tree
// with its inherited disabled flag. A host composes its own tree; it never has to
// flatten it for the primitive.
//
// The part names and markup are the component's: `separator`, `group`, `input`,
// `link`, `button` on the root (`role=toolbar`, no `data-part`), each carrying the
// same `data-slot`/`data-part`/`data-toolbar-item` hooks the stylesheet and the
// engine keyed on.
//
// The legacy component is ../components/toolbar (still shipped for those
// adapters); the item types are imported from it so a host's `ToolbarItem[]`
// type-checks against both.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindRovingGroup, readDirectionForKey } from "../bindings/roving-dom";
import { inputKey, preventInputDefault } from "../kernel/input";
import type { ReadingDirectionProbe } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PartAddress, PrimitivePartContext } from "../primitive";
import type { AttrValue } from "../description";
import type { ToolbarItem } from "./toolbar-logic";
import { rovingKey, rovingTabStop } from "./roving-core";
import type { RovingItem } from "./roving-core";

export type PrimitiveToolbarOptions = {
  /** Which arrow pair moves; also announced to assistive technology. */
  orientation?: "horizontal" | "vertical";
  /** Disables the whole group, not just its look. */
  disabled?: boolean;
  /** Accessible name of the toolbar. */
  label?: string;
  items?: readonly ToolbarItem[];
  /** Adapter-owned probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /** Reports an activated item. The host owns whatever that action does. */
  onClick?: (value: string) => void;
  /** Older name for `onClick`; folded by the kernel, one call per gesture. */
  onAction?: (value: string) => void;
};

export type PrimitiveToolbarState = {
  /** The leaf whose element carries the tab stop (empty when none can). */
  activeValue: string;
  /**
   * Bumped when a keyboard move or `focusItem` asks the adapter to move DOM
   * focus. A pointer or Tab focus does not bump it: focus is already there.
   */
  focusRequest: number;
};

export type PrimitiveToolbarApi = {
  /** Moves the tab stop and focus to an entry, for host-driven shortcuts. */
  focusItem(value: string): void;
  /** Records focus an entry already received, without asking for focus. */
  trackFocus(value: string): void;
  /** The value that carries the tab stop right now. */
  readonly activeValue: string;
};

type ToolbarContext = PrimitivePartContext<
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
  PrimitiveToolbarApi
>;

/** One entry and whether it is disabled, its group's flag included. */
interface ToolbarNode {
  readonly item: ToolbarItem;
  readonly disabled: boolean;
}

/** The entry's own kind, with the button's optional spelling made explicit. */
function kindOf(item: ToolbarItem): "button" | "link" | "input" | "separator" | "group" {
  return item.kind ?? "button";
}

/** Whether the entry itself is disabled; a separator has no such flag. */
function ownDisabled(item: ToolbarItem): boolean {
  return item.kind === "separator" ? false : item.disabled === true;
}

function toolbarItems(options: PrimitiveToolbarOptions): readonly ToolbarItem[] {
  return options.items ?? [];
}

/** Walks the tree depth first, carrying a group's disabled flag into its items. */
function walkToolbar(
  items: readonly ToolbarItem[],
  inherited: boolean,
  visit: (item: ToolbarItem, disabled: boolean) => void,
): void {
  for (const item of items) {
    const disabled = inherited || ownDisabled(item);
    visit(item, disabled);
    if (item.kind === "group") {
      walkToolbar(item.items, disabled, visit);
    }
  }
}

/** The entry with this value and its inherited disabled flag, or undefined. */
function findToolbarNode(
  items: readonly ToolbarItem[],
  value: string,
  inherited: boolean,
): ToolbarNode | undefined {
  for (const item of items) {
    const disabled = inherited || ownDisabled(item);
    if (item.value === value) {
      return { item, disabled };
    }
    if (item.kind === "group") {
      const hit = findToolbarNode(item.items, value, disabled);
      if (hit !== undefined) {
        return hit;
      }
    }
  }
  return undefined;
}

/**
 * Every entry that can take focus, depth first: groups are flat to the roving
 * model, a separator is a divider and not a stop.
 */
function rovingItems(options: PrimitiveToolbarOptions): RovingItem[] {
  const entries: RovingItem[] = [];
  walkToolbar(toolbarItems(options), options.disabled === true, (item, disabled) => {
    const kind = kindOf(item);
    if (kind === "button" || kind === "link" || kind === "input") {
      entries.push({ value: item.value, disabled });
    }
  });
  return entries;
}

/** The leaves a toolbar counts (a separator and a group are not one). */
function toolbarCount(options: PrimitiveToolbarOptions): number {
  let count = 0;
  walkToolbar(toolbarItems(options), false, (item) => {
    const kind = kindOf(item);
    if (kind !== "separator" && kind !== "group") {
      count += 1;
    }
  });
  return count;
}

export const toolbarPrimitive = definePrimitive<
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
  PrimitiveToolbarApi
>({
  name: "toolbar",
  defaults: {
    orientation: "horizontal",
    disabled: false,
    label: "Toolbar",
    items: [],
    directionForKey: readDirectionForKey,
  },
  options: {
    orientation: "string",
    disabled: "boolean",
    label: "string",
    items: "value",
    directionForKey: "callback",
    onClick: "callback",
    onAction: "callback",
  },
  aliasedAs: { onClick: ["onAction"] },
  state: (options) => ({
    activeValue: rovingTabStop(rovingItems(options)),
    focusRequest: 0,
  }),
  // Items can disappear, become disabled or change orientation; the tab stop
  // follows the first enabled entry when the one it named is gone.
  sync: (options, state) => {
    const next = rovingTabStop(rovingItems(options), state.activeValue);
    return next === state.activeValue ? undefined : { activeValue: next };
  },
  api: ({ get, set, options }) => {
    const entryOf = (value: string): RovingItem | undefined =>
      rovingItems(options()).find((item) => item.value === value);

    return {
      focusItem(value) {
        const entry = entryOf(value);
        if (entry === undefined || entry.disabled === true) {
          return;
        }
        set({ activeValue: value, focusRequest: get().focusRequest + 1 });
      },
      trackFocus(value) {
        const entry = entryOf(value);
        if (entry === undefined || entry.disabled === true) {
          return;
        }
        if (get().activeValue !== value) {
          set({ activeValue: value });
        }
      },
      get activeValue() {
        return get().activeValue;
      },
    };
  },
  slots: (_state, options) => {
    const orientation = options.orientation ?? "horizontal";
    const rootDisabled = options.disabled === true;

    const nodeFor = (address: PartAddress): ToolbarNode | undefined =>
      address.scope === undefined
        ? undefined
        : findToolbarNode(toolbarItems(options), address.scope, rootDisabled);

    /** The tab stop, written the way the engine wrote it. */
    const tabIndexOf = (
      current: PrimitiveToolbarState,
      value: string,
      disabled: boolean,
    ): number | undefined => {
      if (rootDisabled) {
        // A disabled toolbar stops the engine, which removes every tabindex; no
        // item is left in the tab order.
        return undefined;
      }
      return !disabled && current.activeValue === value ? 0 : -1;
    };

    /**
     * Reports an activation. A separator, a group and a text field are not
     * actions; a disabled entry refuses.
     */
    const activate = (ctx: ToolbarContext, value: string): void => {
      if (rootDisabled) {
        return;
      }
      const node = findToolbarNode(toolbarItems(options), value, rootDisabled);
      if (node === undefined || node.disabled) {
        return;
      }
      const kind = kindOf(node.item);
      if (kind !== "button" && kind !== "link") {
        return;
      }
      ctx.emit("onClick", value);
    };

    /** The arrow/Home/End contract, plus the engine's always-prevent rule. */
    const move = (ctx: ToolbarContext, event: unknown): void => {
      if (rootDisabled) {
        return;
      }
      const result = rovingKey(event, rovingItems(options), ctx.api.activeValue, {
        orientation,
        loop: false,
        dir: options.directionForKey?.(event) ?? "ltr",
      });
      if (!result.handled) {
        return;
      }
      preventInputDefault(event);
      if (result.next !== undefined) {
        ctx.api.focusItem(result.next);
      }
    };

    const track = (ctx: ToolbarContext, value: string, disabled: boolean) => (): void => {
      if (!disabled) {
        ctx.api.trackFocus(value);
      }
    };

    return {
      root: {
        tag: "div",
        role: "toolbar",
        attrs: (): Record<string, AttrValue> => ({
          role: "toolbar",
          "data-slot": "toolbar",
          "aria-orientation": orientation,
          "aria-label": options.label ?? "Toolbar",
          "aria-disabled": rootDisabled ? "true" : undefined,
          "data-orientation": orientation,
          "data-disabled": rootDisabled ? "" : undefined,
          "data-count": toolbarCount(options),
        }),
        bind: (el, ctx) =>
          bindRovingGroup(el, ctx, {
            selector: "[data-toolbar-item]",
            targetValue: (s) => s.activeValue,
            focusRequest: (s) => s.focusRequest,
          }),
      },
      separator: {
        tag: "div",
        when: (_current, _options, address) => {
          const node = nodeFor(address);
          return node !== undefined && kindOf(node.item) === "separator";
        },
        state: (_current, _options, address) => ({
          value: address.scope ?? "",
          orientation: orientation === "horizontal" ? "vertical" : "horizontal",
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "separator",
          // A separator divides along the cross axis: a horizontal bar's
          // divider is a vertical line.
          "aria-orientation": orientation === "horizontal" ? "vertical" : "horizontal",
          "data-part": "separator",
          "data-slot": "toolbar-separator",
        }),
      },
      group: {
        tag: "div",
        when: (_current, _options, address) => {
          const node = nodeFor(address);
          return node !== undefined && kindOf(node.item) === "group";
        },
        state: (_current, _options, address) => {
          const node = nodeFor(address);
          return {
            value: address.scope ?? "",
            disabled: node?.disabled === true,
            label: node?.item.kind === "group" ? (node.item.label ?? "") : "",
          };
        },
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const node = nodeFor(address);
          if (node === undefined || node.item.kind !== "group") {
            return {};
          }
          return {
            role: "group",
            "aria-label": node.item.label,
            "data-part": "group",
            "data-slot": "toolbar-group",
            "data-disabled": node.disabled ? "" : undefined,
          };
        },
      },
      input: {
        tag: "input",
        when: (_current, _options, address) => {
          const node = nodeFor(address);
          return node !== undefined && kindOf(node.item) === "input";
        },
        state: (_current, _options, address) => {
          const node = nodeFor(address);
          const item = node?.item.kind === "input" ? node.item : undefined;
          return {
            value: item?.text ?? "",
            disabled: node?.disabled === true,
            state: node?.disabled === true ? "disabled" : "idle",
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const node = nodeFor(address);
          if (node === undefined || node.item.kind !== "input") {
            return {};
          }
          const item = node.item;
          return {
            type: "text",
            "aria-label": item.label,
            placeholder: item.placeholder,
            value: item.text ?? "",
            disabled: node.disabled ? true : undefined,
            "aria-disabled": node.disabled ? "true" : undefined,
            "data-value": item.value,
            "data-state": node.disabled ? "disabled" : "idle",
            "data-disabled": node.disabled ? "" : undefined,
            "data-part": "input",
            "data-slot": "toolbar-input",
            // The roving engine's item hook. An input is a stop; Enter stays its
            // own (a field submits a query), which is why the activation keys are
            // not claimed on this part.
            "data-toolbar-item": "",
            tabindex: tabIndexOf(current, item.value, node.disabled),
          };
        },
        on: (_current, _options, ctx, address) => {
          const node = nodeFor(address);
          if (node === undefined || node.item.kind !== "input") {
            return {};
          }
          const item = node.item;
          return {
            input: (event) => {
              if (node.disabled) {
                return;
              }
              const target = event.target as { value?: unknown } | null;
              if (target !== null && typeof target.value === "string") {
                item.onInput?.(target.value);
              }
            },
            keydown: (event) => move(ctx, event),
            focus: track(ctx, item.value, node.disabled),
          };
        },
      },
      link: {
        tag: "a",
        when: (_current, _options, address) => {
          const node = nodeFor(address);
          return node !== undefined && kindOf(node.item) === "link";
        },
        state: (_current, _options, address) => {
          const node = nodeFor(address);
          return {
            value: address.scope ?? "",
            disabled: node?.disabled === true,
            state: node?.disabled === true ? "disabled" : "idle",
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const node = nodeFor(address);
          if (node === undefined || node.item.kind !== "link") {
            return {};
          }
          const item = node.item;
          return {
            // A disabled link must not navigate, and the browser would follow an
            // href it can see, so the attribute is withheld too.
            href: node.disabled ? undefined : item.href,
            role: "link",
            "aria-disabled": node.disabled ? "true" : undefined,
            "aria-label": item.label,
            "data-value": item.value,
            "data-state": node.disabled ? "disabled" : "idle",
            "data-disabled": node.disabled ? "" : undefined,
            "data-part": "link",
            "data-slot": "toolbar-link",
            "data-toolbar-item": "",
            tabindex: tabIndexOf(current, item.value, node.disabled),
          };
        },
        on: (_current, _options, ctx, address) => {
          const node = nodeFor(address);
          if (node === undefined || node.item.kind !== "link") {
            return {};
          }
          const item = node.item;
          return {
            click: (event) => {
              if (node.disabled) {
                preventInputDefault(event);
                return;
              }
              activate(ctx, item.value);
            },
            // A link answers Enter itself: claiming it would stop the
            // navigation the entry exists for. Only the arrows move.
            keydown: (event) => move(ctx, event),
            focus: track(ctx, item.value, node.disabled),
          };
        },
      },
      button: {
        tag: "button",
        when: (_current, _options, address) => {
          const node = nodeFor(address);
          return node !== undefined && kindOf(node.item) === "button";
        },
        state: (_current, _options, address) => {
          const node = nodeFor(address);
          return {
            value: address.scope ?? "",
            disabled: node?.disabled === true,
            state: node?.disabled === true ? "disabled" : "idle",
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const node = nodeFor(address);
          if (node === undefined || kindOf(node.item) !== "button") {
            return {};
          }
          const item = node.item;
          return {
            type: "button",
            role: "button",
            "data-part": "button",
            "data-slot": "toolbar-button",
            disabled: node.disabled ? true : undefined,
            "aria-disabled": node.disabled ? "true" : undefined,
            "data-value": item.value,
            "data-state": node.disabled ? "disabled" : "idle",
            "data-disabled": node.disabled ? "" : undefined,
            "data-toolbar-item": "",
            tabindex: tabIndexOf(current, item.value, node.disabled),
          };
        },
        on: (_current, _options, ctx, address) => {
          const node = nodeFor(address);
          if (node === undefined || kindOf(node.item) !== "button") {
            return {};
          }
          const item = node.item;
          return {
            click: () => activate(ctx, item.value),
            keydown: (event) => {
              if (rootDisabled) {
                return;
              }
              const key = inputKey(event);
              if (key === "Enter" || key === " " || key === "Spacebar") {
                // A native button would turn Enter/Space into a click itself;
                // handling both here keeps the contract the same in jsdom, in a
                // browser and for a host that drives the api.
                if (node.disabled) {
                  return;
                }
                preventInputDefault(event);
                activate(ctx, item.value);
                return;
              }
              move(ctx, event);
            },
            focus: track(ctx, item.value, node.disabled),
          };
        },
      },
    };
  },
});
