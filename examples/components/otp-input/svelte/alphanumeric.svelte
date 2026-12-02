<!--
  The Svelte port of components/otp-input/react/alphanumeric.tsx (otp-input-alphanumeric): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { OtpInput } from "@bevelo/svelte";

  let code = $state("");

  function changed(next: string): void {
    code = next;
  }
</script>

<div class="stack">
  <OtpInput type="alphanumeric" label="Backup code" onChange={changed} />
  <p data-log>value: {code === "" ? "(empty)" : code}</p>
</div>
