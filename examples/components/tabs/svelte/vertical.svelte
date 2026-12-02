<!--
  The Svelte port of components/tabs/react/vertical.tsx (tabs-vertical): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tabs } from "@bevelo/svelte";

  const items = [
    { value: "build", label: "Build", content: [{ tag: "p", children: ["Passed in 3 minutes 40 seconds."] }] },
    { value: "test", label: "Test", content: [{ tag: "p", children: ["Two flaky specs were retried and passed."] }] },
    { value: "deploy", label: "Deploy", content: [{ tag: "p", children: ["Waiting for an approver."] }] },
  ];
</script>

<Tabs label="Release stages" orientation="vertical" defaultValue="build" items={items} />
