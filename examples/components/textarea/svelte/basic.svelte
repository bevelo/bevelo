<!--
  The Svelte port of components/textarea/react/basic.tsx (textarea-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field, Textarea } from "@bevelo/svelte";
</script>

<Field label="Message">
  <Textarea name="message" placeholder="Type your message here…" />
</Field>
