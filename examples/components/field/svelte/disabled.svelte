<!--
  The Svelte port of components/field/react/disabled.tsx (field-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const control: Child[] = [
    {
      tag: "input",
      attrs: {
        id: "workspace-name",
        value: "acme",
        readonly: true,
        disabled: true,
        "aria-describedby": "workspace-name-hint",
      },
    },
  ];
</script>

<Field
  id="workspace-name"
  label="Workspace name"
  hint="Read-only for the free plan."
  disabled
  children={control}
/>
