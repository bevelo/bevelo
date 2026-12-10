import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
  TriggerMenuStatus,
} from "@bevelo/solid/trigger-menu";
import {
  fixtureTriggers,
  selectAction,
  triggerMenuFixture as fixture,
  triggerMenuOptions,
} from "../../../../../e2e/conformance/fixtures/trigger-menu";

function Composer(props: {
  readonly name: string;
  readonly reportAction: (value: string) => void;
  readonly reportOpen: (value: string) => void;
}) {
  const options = triggerMenuOptions();
  return (
    <TriggerMenu
      triggers={fixtureTriggers()}
      autoHighlight={options.autoHighlight}
      onOpenChange={(open, details) => props.reportOpen(`${open}:${details?.reason ?? "unknown"}`)}
      onSelect={(value, details) => props.reportAction(selectAction(value, details.arguments))}
    >
      <label class="label" for={`${props.name}-field`}>{props.name}</label>
      <TriggerMenuInput
        id={`${props.name}-field`}
        name="message"
        class="e2e-trigger-input"
        aria-label={props.name}
        multiline={!options.input}
      />
      <TriggerMenuHint class="e2e-trigger-hint" />
      <TriggerMenuStatus class="e2e-trigger-status" />
      <TriggerMenuContent class="e2e-trigger-popup">
        {options.empty ? <TriggerMenuEmpty class="e2e-trigger-empty">{fixture.empty}</TriggerMenuEmpty> : null}
        <TriggerMenuList>
          {(state) => (
            <For each={state.items}>
              {(item) => (
                <TriggerMenuItem
                  value={item.value}
                  label={item.label}
                  disabled={item.disabled ?? false}
                  class="e2e-trigger-item"
                >
                  {item.label}
                </TriggerMenuItem>
              )}
            </For>
          )}
        </TriggerMenuList>
      </TriggerMenuContent>
    </TriggerMenu>
  );
}

function Fixture() {
  const [action, setAction] = createSignal("");
  const [open, setOpen] = createSignal("");
  const [submitted, setSubmitted] = createSignal("");
  const options = triggerMenuOptions();
  const composer = (name: string) => (
    <Composer
      name={name}
      reportAction={(value) => setAction(value)}
      reportOpen={(value) => setOpen(value)}
    />
  );
  return (
    <div class="fixture e2e-trigger-fixture">
      <button type="button">Before</button>
      <form
        aria-label={fixture.formLabel}
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(String(new FormData(event.currentTarget).get("message")));
        }}
      >
        {composer(fixture.label)}
        {options.twice ? composer("Second") : null}
        <button type="submit">{fixture.submit}</button>
      </form>
      <button type="button">After</button>
      <output role="status" aria-label="Last action">{action()}</output>
      <output role="status" aria-label="Open">{open()}</output>
      <output role="status" aria-label="Submitted">{submitted()}</output>
    </div>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <Fixture />, root);
}
