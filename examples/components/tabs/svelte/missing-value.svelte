<!--
  The Svelte port of components/tabs/react/missing-value.tsx (tabs-missing-value): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tabs } from "@bevelo/svelte";

  let value = $state("archived");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Back on a tab that exists."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
  ];
</script>

<div class="stack">
  <Tabs label="Messages" value={value} onChange={(next) => (value = next)} items={items} />
  <p data-log>host value: {value}</p>
  <button type="button" onclick={() => (value = "inbox")}>Point the value at a real tab</button>
</div>
