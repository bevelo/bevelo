<!--
  The Svelte port of components/accordion/react/keep-mounted.tsx (accordion-keep-mounted): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Accordion } from "@bevelo/svelte";

  const items = [
    {
      value: "draft",
      label: "Draft",
      content: ["This section cannot be closed: pressing its trigger does nothing."],
    },
    {
      value: "published",
      label: "Published",
      content: ["Closed panels stay mounted while this one opens."],
    },
  ];
</script>

<Accordion
  id="accordion-keep-mounted"
  keepMounted
  collapsible={false}
  defaultValue={["draft"]}
  {items}
/>
