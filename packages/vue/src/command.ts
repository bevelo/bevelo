// The Vue adapter for `Command`: the primitive owns the
// query, the filtering, the groups and the keyboard contract; core's focus
// layer owns dismissal and focus containment; Vue owns the rows, the count
// text, and the global shortcut registration.
//
// With slot content (or `items` or `pages`) and none of the palette's props
// (`groups`, `open`, `defaultOpen`, `openShortcut`), `Command` is the inline
// list instead: see ./command-inline.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount } from "vue";
import type { PropType } from "vue";
import { commandPrimitive } from "@bevelo/core";
import type { CommandData, CommandFilterMode, PrimitiveCommandApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import type { VNodeChild } from "vue";
import { vueOptions } from "./options";
import { setupInlineCommand } from "./command-inline";
import type { CommandApi } from "./command-inline";

const schema = vueOptions(commandPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
  query: ["query", "onInput"],
});

const NO_GROUPS: readonly never[] = [];
const noop = (): void => {};

interface CommandItemRow {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly icon?: never;
}

export const Command = defineComponent({
  name: "Command",
  inheritAttrs: false,
  props: {
    ...schema.props,
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    query: { type: String, required: false },
    placeholder: { type: String, default: "Type a command…" },
    label: { type: String, required: false },
    groups: { type: Array, required: false },
    filter: { type: [Function, Boolean, String] as PropType<CommandFilterMode>, required: false, default: undefined },
    shortcuts: { type: Object, required: false },
    openShortcut: { type: String, default: "" },
    id: { type: String, default: "" },
    idSeed: { type: String, required: false },
    /** Structured command data the inline list's slot receives as `items`. */
    items: { type: Array as PropType<CommandData>, required: false },
    /** The inline list's loading status (`"loading"`, `"idle"`, ...). */
    status: { type: String, required: false },
    /** The inline list's page stack; `v-model:pages` keeps it in step. */
    pages: { type: Array as PropType<readonly string[]>, required: false },
    /** A one-page stack; `v-model:page` keeps it in step. */
    page: { type: String, required: false },
    /** Receives `api` while mounted. */
    controller: { type: Object as PropType<{ api?: CommandApi }>, required: false },
  },
  emits: {
    ...schema.emits,
    highlight: (_value: string | undefined, _details: { readonly index: number }) => true,
    pagesChange: (_pages: string[]) => true,
    "update:pages": (_pages: string[]) => true,
    pageChange: (_page: string | undefined) => true,
    "update:page": (_page: string | undefined) => true,
  },
  setup(props, { attrs, slots, emit, expose }) {
    const inline =
      props.groups === undefined &&
      props.open === undefined &&
      props.modelValue === undefined &&
      props.defaultOpen === undefined &&
      props.openShortcut === "" &&
      (slots.default !== undefined || props.items !== undefined || props.pages !== undefined);
    if (inline) {
      return setupInlineCommand(props, {
        attrs,
        slots,
        expose,
        emit: emit as (event: string, ...args: unknown[]) => void,
      });
    }

    const handle = usePrimitive(commandPrimitive, schema.bind(props, () => ({
      groups: props.groups ?? NO_GROUPS,
      label: props.label ?? "Command palette",
      filter: typeof props.filter === "function" ? props.filter : undefined,
    })));
    const primitiveApi = handle.api as unknown as PrimitiveCommandApi;
    const api = handle.api as unknown as {
      matches(): readonly { group: { id: string; label: string }; items: readonly CommandItemRow[] }[];
      count(): number;
    };
    // Pages and a host-requested highlight belong to the inline list; here they
    // are no-ops, so one controller shape fits both modes.
    const controllerApi: CommandApi = {
      ...primitiveApi,
      run: (id?: string) => (id === undefined ? primitiveApi.activeId() !== undefined && (primitiveApi.runActive(), true) : primitiveApi.run(id)),
      push: noop,
      pop: noop,
      setValue: noop,
      focus: noop,
    };
    if (props.controller !== undefined) props.controller.api = controllerApi;
    onBeforeUnmount(() => {
      if (props.controller !== undefined) delete props.controller.api;
    });
    expose({ api: controllerApi });

    return () => {
      void handle.revision.value;
      const total = api.count();
      const matched = api.matches();
      const countText =
        total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands";

      const input = renderPart(handle, "input", {
        key: "input",
        onChange: noop,
      });
      const status = renderPart(handle, "status", { key: "status" },
        total > 0 ? countText : null);
      const empty = renderPart(handle, "empty", { key: "empty" }, "No commands found");

      const rows: VNodeChild[] = [];
      matched.forEach((match, groupIndex) => {
        const items: VNodeChild[] = [];
        match.items.forEach((item, itemIndex) => {
          const address = { index: itemIndex, scope: String(groupIndex) };
          const icon = item.icon === undefined
            ? null
            : renderPart(handle, "item-icon", { key: "icon" },
                descriptionNodes(item.icon), address);
          const labelNode = renderPart(handle, "option-label", { key: "label" },
            item.label, address);
          const shortcut = renderPart(handle, "option-shortcut", { key: "shortcut" },
            item.shortcut ?? "", address);
          items.push(renderPart(handle, "option", { key: item.id },
            [h(Fragment, null, [icon, labelNode, shortcut])], address));
        });
        const heading = renderPart(handle, "group-label", { key: "heading" },
          match.group.label, { index: groupIndex });
        rows.push(renderPart(handle, "group", { key: match.group.id },
          [h(Fragment, null, [heading, ...(items)])], { index: groupIndex }));
      });
      const list = renderPart(handle, "list", { key: "list" }, [
        h(Fragment, null, [...(rows), total === 0 ? empty : null]),
      ]);
      const slotContent = slots.default?.();
      const body = h("div", { "data-slot": "panel-content", style: { display: "contents" } }, slotContent);

      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [
        h(Fragment, null, [input, status, list, body]),
      ], { portal: true });
    };
  },
});

/** Props for `Command`. */
export type CommandProps = InstanceType<typeof Command>["$props"];

export {
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandSeparator,
  CommandShortcut,
  CommandStatus,
} from "./command-inline";
export type { CommandApi, CommandItemState, CommandListState } from "./command-inline";
export type { CommandData, CommandDataItem, CommandFilterMode } from "@bevelo/core";
