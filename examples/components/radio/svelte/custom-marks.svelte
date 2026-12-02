<!--
  The Svelte port of components/radio/react/custom-marks.tsx (radio-custom-marks): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { icon } from "@bevelo/icons";
  import { Radio } from "@bevelo/svelte";

  let value = $state("light");

  const themes = [
    { value: "light", label: "Light", icon: [icon("sun")] },
    { value: "dark", label: "Dark", icon: [icon("moon")] },
    { value: "system", label: "System", icon: [icon("monitor")] },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Radio
    label="Theme"
    {value}
    items={themes}
    indicator={[icon("check")]}
    onChange={changed}
  />
  <p class="muted" data-log>selected: {value}</p>
  <p class="muted">
    The check is the group's mark; the sun, moon and monitor are each item's icon. Both
    are aria-hidden, so Light, Dark and System remain the accessible names.
  </p>
</div>
