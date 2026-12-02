<!--
  The Svelte port of components/tabs/react/manual.tsx (tabs-manual): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tabs } from "@bevelo/svelte";

  let value = $state("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Selected when the host was last told."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Arrow here and the panel stays on Inbox until you press Enter."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
    { value: "archive", label: "Archive", disabled: true, content: [{ tag: "p", children: ["Never shown: the tab cannot be selected."] }] },
  ];
</script>

<div class="stack">
  <Tabs
    label="Mailboxes"
    activationMode="manual"
    value={value}
    onChange={(next) => (value = next)}
    items={items}
  />
  <p data-log>selected: {value}</p>
</div>
