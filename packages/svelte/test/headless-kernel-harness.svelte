<script lang="ts">
  import { definePrimitive } from "@ui-kit/core";
  import { bindPartAction, partProps, usePrimitive } from "../src/headless.svelte";

  let { label = undefined as string | undefined, veto = false } = $props();

  const probePrimitive = definePrimitive<
    { label?: string },
    { label: string; highlighted: number; count: number },
    { highlight(i: number): void; inc(): void }
  >({
    name: "svelte-kernel-probe",
    options: { label: "string" },
    defaults: { label: "DefaultLabel" },
    live: ["highlighted"],
    state: (opts) => ({
      label: opts.label ?? "DefaultLabel",
      highlighted: 0,
      count: 0,
    }),
    sync: (opts) => ({ label: opts.label ?? "DefaultLabel" }),
    api: ({ get, set }) => ({
      highlight: (i) => set({ highlighted: i }),
      inc: () => set({ count: get().count + 1 }),
    }),
    slots: () => ({
      root: {
        tag: "button",
        role: "button",
        live: (s) => ({ "data-highlighted": String(s.highlighted) }),
        attrs: (s) => ({
          "data-label": s.label,
          "data-count": String(s.count),
        }),
        press: ({ api }) => api.inc(),
      },
    }),
  });

  const handle = usePrimitive(probePrimitive as never, () => ({ label }));
  const props = $derived(
    partProps(handle.part("root"), {
      onclick: (e: Event) => {
        if (veto) e.preventDefault();
      },
    }),
  );

  export function highlight(index: number) {
    (handle.api as { highlight(i: number): void }).highlight(index);
  }
</script>

<button use:bindPartAction={{ handle, name: "root" }} {...props}>probe</button>
