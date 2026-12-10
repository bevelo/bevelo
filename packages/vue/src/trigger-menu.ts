// The Vue adapter for `TriggerMenu`: the trigger primitive
// owns the button's keyboard contract; the nested Menu (itself headless) owns
// the panel; the controller bridge carries the primitive's open/close requests
// into the menu, and `observeOpen` decides whether a close hands focus back to
// the button.
//
// With slot content, `TriggerMenu` is the editor mode instead: a text field
// opens it on a trigger character. See ./trigger-menu-inline.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount, ref } from "vue";
import type { PropType } from "vue";
import { triggerMenuPrimitive } from "@bevelo/core";
import type { PopupPlacement, PrimitiveMenuApi, Schedule, TextEditorAdapter, TriggerDefinition } from "@bevelo/core";
import type { TriggerSessionEditor } from "@bevelo/core/trigger-session";
import { usePrimitive, renderPart } from "./headless";
import { Menu } from "./menu";
import { vueOptions } from "./options";
import { compactProps } from "./vue-helpers";
import { setupEditorTriggerMenu } from "./trigger-menu-inline";
import type { TriggerMenuApi, TriggerMenuSelectDetails } from "./trigger-menu-inline";

const schema = vueOptions(triggerMenuPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export const TriggerMenu = defineComponent({
  name: "TriggerMenu",
  inheritAttrs: false,
  props: {
    ...schema.props,
    triggerLabel: { type: String, default: "Menu" },
    items: { type: Array, required: false },
    placement: { type: String as PropType<PopupPlacement>, required: false },
    label: { type: String, default: "" },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    closeOnSelect: { type: Boolean, required: false, default: undefined },
    hoverDelay: { type: Number, required: false },
    schedule: { type: Function as PropType<Schedule>, required: false },
    disabled: { type: Boolean, required: false, default: undefined },
    id: { type: String, required: false },
    /** The text editor the editor mode reads; `<TriggerMenuInput>` when absent. */
    editor: { type: Object as PropType<TextEditorAdapter | TriggerSessionEditor>, required: false },
    /** The trigger characters the editor mode opens on. */
    triggers: { type: Array as PropType<readonly TriggerDefinition[]>, required: false },
    /** Whether the first match is highlighted as the query changes. */
    autoHighlight: { type: Boolean, required: false, default: undefined },
    /** Receives `api` while mounted. */
    controller: { type: Object as PropType<{ api?: TriggerMenuApi }>, required: false },
  },
  emits: {
    ...schema.emits,
    select: (_value: string, _details?: TriggerMenuSelectDetails) => true,
    queryChange: (
      _query: string,
      _details: { readonly trigger?: string | undefined; readonly argument?: string | undefined },
    ) => true,
  },
  setup(props, { attrs, emit, slots, expose }) {
    if (slots.default !== undefined) {
      return setupEditorTriggerMenu(props, {
        attrs,
        slots,
        expose,
        emit: emit as (event: string, ...args: unknown[]) => void,
      });
    }

    const buttonElement = ref<HTMLButtonElement | null>(null);
    // The bridge into the nested menu's primitive api.
    const menuController: { api?: PrimitiveMenuApi } = {};

    const handle = usePrimitive(triggerMenuPrimitive, schema.bind(props, () => {
      const options: Record<string, unknown> = {
        items: props.items ?? EMPTY_ITEMS,
        requestToggle: (request: string) => {
          if (request === "open") {
            menuController.api?.open();
            return;
          }
          menuController.api?.close();
        },
      };
      if (props.placement !== undefined) options["placement"] = props.placement;
      if (props.label !== "") options["label"] = props.label;
      if (props.open !== undefined) options["open"] = props.open;
      if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
      if (props.closeOnSelect !== undefined) options["closeOnSelect"] = props.closeOnSelect;
      if (props.hoverDelay !== undefined) options["hoverDelay"] = props.hoverDelay;
      if (props.schedule !== undefined) options["schedule"] = props.schedule;
      if (props.disabled !== undefined) options["disabled"] = props.disabled;
      if (props.id !== undefined) options["id"] = props.id;
      return options;
    }));
    const api = handle.api as unknown as {
      observeOpen(next: boolean): boolean;
      markReturnFocus(): void;
    };

    const controllerApi: TriggerMenuApi = {
      open: () => menuController.api?.open(),
      close: () => menuController.api?.close(),
      toggle: () => {
        if (menuController.api?.isOpen() === true) menuController.api.close();
        else menuController.api?.open();
      },
      isOpen: () => menuController.api?.isOpen() ?? false,
      focus: () => buttonElement.value?.focus(),
      insert: () => {},
    };
    if (props.controller !== undefined) props.controller.api = controllerApi;
    onBeforeUnmount(() => {
      if (props.controller !== undefined) delete props.controller.api;
    });
    expose({ api: controllerApi });

    return () => {
      void handle.revision.value;
      const panelLabel = props.label === "" ? props.triggerLabel : props.label;
      const panel = h(Menu, compactProps({
        controller: menuController,
        anchor: () => buttonElement.value ?? undefined,
        items: props.items,
        placement: props.placement,
        label: panelLabel,
        open: props.open,
        defaultOpen: props.defaultOpen,
        closeOnSelect: props.closeOnSelect,
        hoverDelay: props.hoverDelay,
        schedule: props.schedule,
        onSelect: (selected: string) => {
          api.markReturnFocus();
          emit("select", selected, { arguments: {}, insert: () => {} });
        },
        onOpenChange: (next: boolean) => {
          const shouldFocus = api.observeOpen(next);
          emit("openChange", next);
          emit("update:open", next);
          emit("update:modelValue", next);
          if (!next && shouldFocus) {
            buttonElement.value?.focus();
          }
        },
      }));
      const triggerPart = renderPart(handle, "trigger", {
        key: "trigger",
        ref: (node: unknown) => {
          buttonElement.value = node instanceof HTMLButtonElement ? node : null;
        },
      }, props.triggerLabel);
      const hostPart = renderPart(handle, "menu-host", { key: "menu-host" });
      return renderPart(handle, "root", attrs, [
        h(Fragment, null, [triggerPart, hostPart, panel]),
      ]);
    };
  },
});

/** Props for `TriggerMenu`. */
export type TriggerMenuProps = InstanceType<typeof TriggerMenu>["$props"];

export {
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuList,
  TriggerMenuSeparator,
  TriggerMenuStatus,
} from "./trigger-menu-inline";
export type {
  TriggerMenuApi,
  TriggerMenuItemsState,
  TriggerMenuListState,
  TriggerMenuSelectDetails,
} from "./trigger-menu-inline";
export type { TextOffsetRange, TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";
export { textFieldAdapter } from "@bevelo/core";
export type {
  TextEditorAdapter,
  TriggerDefinition,
  TriggerItemsSource,
  TriggerMenuArgument,
  TriggerMenuDataItem,
} from "@bevelo/core";
