<!--
  The Svelte port of components/tabs/react/controlled.tsx (tabs-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tabs } from "@bevelo/svelte";

  let value = $state("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Four unread messages."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
  ];
</script>

<div class="stack">
  <Tabs label="Messages" value={value} onChange={(next) => (value = next)} items={items} />
  <p data-log>host value: {value}</p>
  <button type="button" onclick={() => (value = "sent")}>Select Sent from the host</button>
</div>
