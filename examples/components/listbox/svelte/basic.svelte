<!--
  The Svelte port of components/listbox/react/basic.tsx (listbox-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Listbox } from "@bevelo/svelte";

  const topics = [
    { value: "comments", label: "Comments" },
    { value: "mentions", label: "Mentions" },
    { value: "reactions", label: "Reactions" },
    { value: "sign-ins", label: "New sign-ins" },
    { value: "billing", label: "Billing" },
  ];
</script>

<div class="stack">
  <Listbox label="Email me about" multiple indicator defaultValue={["mentions"]} options={topics} />
  <p class="muted">Hold Shift to select a range, or Ctrl or ⌘ to add one.</p>
</div>
