<!--
  The Svelte port of components/tabs/react/basic.tsx (tabs-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Tabs } from "@bevelo/svelte";

  const items = [
    {
      value: "profile",
      label: "Profile",
      content: [{ tag: "p", children: ["Your name, email and avatar, shown wherever you comment."] }],
    },
    {
      value: "notifications",
      label: "Notifications",
      content: [{ tag: "p", children: ["Digest mail is on; mentions are sent immediately."] }],
    },
    {
      value: "billing",
      label: "Billing",
      content: [{ tag: "p", children: ["Three seats are in use."] }],
    },
  ];
</script>

<Tabs label="Account" defaultValue="profile" items={items} />
