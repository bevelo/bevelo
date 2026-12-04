<!--
  The Svelte port of components/listbox/react/basic.tsx (listbox-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field, Listbox } from "@bevelo/svelte";

  const topics = [
    { value: "comments", label: "Comments" },
    { value: "mentions", label: "Mentions" },
    { value: "reactions", label: "Reactions" },
    { value: "sign-ins", label: "New sign-ins" },
    { value: "billing", label: "Billing" },
  ];
</script>

<Field label="Email me about" hint="Hold Shift to select a range, or Ctrl or ⌘ to add one.">
  <Listbox multiple indicator defaultValue={["mentions"]} options={topics} />
</Field>
