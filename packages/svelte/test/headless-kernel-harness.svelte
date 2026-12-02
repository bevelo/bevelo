<script lang="ts">
  import { definePrimitive } from "@bevelo/core";
  import { bindPartAction, partProps, usePrimitive } from "../src/headless.svelte.js";

  let {
    label,
    veto = false,
    onAttrsEval,
    onItemEval,
  }: {
    label?: string | undefined;
    veto?: boolean;
    onAttrsEval?: (() => void) | undefined;
    onItemEval?: ((index: number) => void) | undefined;
  } = $props();

  const probePrimitive = definePrimitive<
    { label?: string },
    { label: string; highlighted: number; count: number; selected: number },
    { highlight(i: number): void; inc(): void; select(i: number): void }
  >({
    name: "svelte-kernel-probe",
    options: { label: "string" },
    defaults: { label: "DefaultLabel" },
    live: ["highlighted"],
    state: (opts) => ({
      label: opts.label ?? "DefaultLabel",
      highlighted: 0,
      count: 0,
      selected: 0,
    }),
    sync: (opts) => ({ label: opts.label ?? "DefaultLabel" }),
    api: ({ get, set }) => ({
      highlight: (i) => set({ highlighted: i }),
      inc: () => set({ count: get().count + 1 }),
      select: (i) => set({ selected: i }),
    }),
    slots: () => ({
      root: {
        tag: "button",
        role: "button",
        live: (s) => ({ "data-highlighted": String(s.highlighted) }),
        attrs: (s) => {
          onAttrsEval?.();
          return {
            "data-label": s.label,
            "data-count": String(s.count),
          };
        },
        press: ({ api }) => api.inc(),
      },
      item: {
        tag: "span",
        role: "option",
        selects: (s, _opts, addr) => [s.selected === addr.index],
        live: (s, _opts, addr) => ({
          "data-item-highlighted": s.highlighted === addr.index ? "true" : undefined,
        }),
        attrs: (s, _opts, addr) => {
          onItemEval?.(addr.index ?? 0);
          return { "aria-selected": String(s.selected === addr.index) };
        },
      },
    }),
  });

  const handle = usePrimitive(probePrimitive, () => ({ label }));
  const rootProps = $derived(
    partProps(handle.part("root"), {
      onclick: (e: Event) => {
        if (veto) e.preventDefault();
      },
    }),
  );
  const item0 = $derived(partProps(handle.part("item", { index: 0 }), { "data-testid": "sv-item-0" }));
  const item1 = $derived(partProps(handle.part("item", { index: 1 }), { "data-testid": "sv-item-1" }));
  const item2 = $derived(partProps(handle.part("item", { index: 2 }), { "data-testid": "sv-item-2" }));

  export function highlight(index: number) {
    (handle.api as { highlight(i: number): void }).highlight(index);
  }
  export function select(index: number) {
    (handle.api as { select(i: number): void }).select(index);
  }
</script>

<button use:bindPartAction={{ handle, name: "root" }} {...rootProps}>probe</button>
<span use:bindPartAction={{ handle, name: "item", address: { index: 0 } }} {...item0}>0</span>
<span use:bindPartAction={{ handle, name: "item", address: { index: 1 } }} {...item1}>1</span>
<span use:bindPartAction={{ handle, name: "item", address: { index: 2 } }} {...item2}>2</span>
