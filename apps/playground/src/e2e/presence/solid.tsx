import { createSignal, For, Show } from "solid-js";
import { render } from "solid-js/web";
import { createPresenceGroupSignal, createPresenceSignal } from "@bevelo/solid/presence";
import { GROUP, groupMode, SWAPPED } from "../shared";

const MODE = { mode: groupMode() };
const keyOf = (value: string): string => value;

function Panel() {
  const [open, setOpen] = createSignal(false);
  const presence = createPresenceSignal(open);
  return (
    <section>
      <button type="button" data-action="toggle" aria-expanded={open()} onClick={() => setOpen((value) => !value)}>
        Toggle
      </button>
      <Show when={presence.mounted()}>
        <div ref={presence.ref} data-panel="" class="e2e-panel">
          Panel
        </div>
      </Show>
    </section>
  );
}

function Group() {
  const [values, setValues] = createSignal<readonly string[]>(GROUP);
  const entries = createPresenceGroupSignal(values, keyOf, () => MODE);
  return (
    <section>
      <button type="button" data-action="swap" onClick={() => setValues(SWAPPED)}>Swap b for d</button>
      <button type="button" data-action="reset" onClick={() => setValues(GROUP)}>Reset</button>
      <ul data-group="" class="e2e-group">
        <For each={entries()}>
          {(entry) => (
            <li ref={entry.ref} data-key={entry.key} class="e2e-member">
              {entry.value()}
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

export function mount(root: HTMLElement): void {
  render(
    () => (
      <>
        <Panel />
        <Group />
      </>
    ),
    root,
  );
}
