<script lang="ts">
  import Field from "../src/field.svelte";
  import Listbox from "../src/listbox.svelte";
  import NumberInput from "../src/number-input.svelte";
  import Radio from "../src/radio.svelte";
  import SegmentedControl from "../src/segmented-control.svelte";
  import Slider from "../src/slider.svelte";
  import Textarea from "../src/textarea.svelte";

  let { kind, label, hint }: { kind: string; label: string; hint?: string } = $props();

  const two = [
    { value: "a", label: "A" },
    { value: "b", label: "B" },
  ];
</script>

<Field {label} {hint}>
  {#if kind === "slider"}
    <Slider defaultValue={75} />
  {:else if kind === "named-slider"}
    <Slider defaultValue={75} label="Master volume" />
  {:else if kind === "number-input"}
    <NumberInput defaultValue={1} />
  {:else if kind === "textarea"}
    <Textarea placeholder="Type your message here…" />
  {:else if kind === "listbox"}
    <Listbox multiple options={two} />
  {:else if kind === "segmented-control"}
    <SegmentedControl defaultValue="a" items={two} />
  {:else if kind === "radio"}
    <Radio defaultValue="a" items={two} />
  {/if}
</Field>
