<!--
  The Svelte port of components/otp-input/react/basic.tsx (otp-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field, OtpInput } from "@bevelo/svelte";
</script>

<Field label="Verification code">
  <OtpInput length={6} groupSize={3} />
</Field>
