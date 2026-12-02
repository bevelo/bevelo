<!--
  The Svelte port of components/otp-input/react/controlled.tsx (otp-input-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button, OtpInput } from "@bevelo/svelte";

  let code = $state("");
</script>

<div class="stack">
  <OtpInput bind:value={code} label="Verification code" />
  <div class="row">
    <Button label="Fill 123456" onClick={() => (code = "123456")} />
    <Button label="Clear" onClick={() => (code = "")} />
  </div>
  <p data-log>value: {code === "" ? "(empty)" : code}</p>
</div>
