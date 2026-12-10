import { createApp, defineComponent, h, shallowRef } from "vue";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
  TriggerMenuStatus,
} from "@bevelo/vue/trigger-menu";
import type { TriggerMenuItemsState } from "@bevelo/vue/trigger-menu";
import {
  fixtureTriggers,
  selectAction,
  triggerMenuFixture as fixture,
  triggerMenuOptions,
} from "../../../../../e2e/conformance/fixtures/trigger-menu";

const Composer = defineComponent({
  props: {
    name: { type: String, required: true },
    reportAction: { type: Function, required: true },
    reportOpen: { type: Function, required: true },
  },
  setup(props) {
    const options = triggerMenuOptions();
    return () =>
      h(
        TriggerMenu,
        {
          triggers: fixtureTriggers(),
          autoHighlight: options.autoHighlight,
          onOpenChange: (open: boolean, details?: { reason: string }) => (props.reportOpen as (value: string) => void)(`${open}:${details?.reason ?? "unknown"}`),
          onSelect: (value: string, details?: { arguments: Record<string, string> }) =>
            (props.reportAction as (value: string) => void)(selectAction(value, details?.arguments ?? {})),
        },
        {
          default: () => [
            h("label", { class: "label", for: `${props.name}-field` }, props.name),
            h(TriggerMenuInput, {
              id: `${props.name}-field`,
              name: "message",
              class: "e2e-trigger-input",
              "aria-label": props.name,
              multiline: !options.input,
            }),
            h(TriggerMenuHint, { class: "e2e-trigger-hint" }),
            h(TriggerMenuStatus, { class: "e2e-trigger-status" }),
            h(TriggerMenuContent, { class: "e2e-trigger-popup" }, {
              default: () => [
                options.empty ? h(TriggerMenuEmpty, { class: "e2e-trigger-empty" }, () => fixture.empty) : null,
                h(TriggerMenuList, null, {
                  default: (state: TriggerMenuItemsState) =>
                    state.items.map((item) =>
                      h(
                        TriggerMenuItem,
                        {
                          key: item.value,
                          value: item.value,
                          ...(item.label === undefined ? {} : { label: item.label }),
                          disabled: item.disabled ?? false,
                          class: "e2e-trigger-item",
                        },
                        () => item.label,
                      ),
                    ),
                }),
              ],
            }),
          ],
        },
      );
  },
});

const Fixture = defineComponent({
  setup() {
    const action = shallowRef("");
    const open = shallowRef("");
    const submitted = shallowRef("");
    const options = triggerMenuOptions();
    const composer = (name: string) =>
      h(Composer, {
        name,
        reportAction: (value: string) => {
          action.value = value;
        },
        reportOpen: (value: string) => {
          open.value = value;
        },
      });
    return () =>
      h("div", { class: "fixture e2e-trigger-fixture" }, [
        h("button", { type: "button" }, "Before"),
        h(
          "form",
          {
            "aria-label": fixture.formLabel,
            onSubmit: (event: SubmitEvent) => {
              event.preventDefault();
              submitted.value = String(new FormData(event.currentTarget as HTMLFormElement).get("message"));
            },
          },
          [composer(fixture.label), options.twice ? composer("Second") : null, h("button", { type: "submit" }, fixture.submit)],
        ),
        h("button", { type: "button" }, "After"),
        h("output", { role: "status", "aria-label": "Last action" }, action.value),
        h("output", { role: "status", "aria-label": "Open" }, open.value),
        h("output", { role: "status", "aria-label": "Submitted" }, submitted.value),
      ]);
  },
});

export function mount(root: HTMLElement): void {
  createApp(Fixture).mount(root);
}
