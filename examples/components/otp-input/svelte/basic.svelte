<!--
  The Svelte port of components/otp-input/react/basic.tsx (otp-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { OtpInput } from "@bevelo/svelte";

  let code = $state("");
  let completed = $state("nothing completed yet");

  function changed(next: string): void {
    code = next;
  }

  function finished(next: string): void {
    completed = next;
  }
</script>

<div class="stack">
  <OtpInput onChange={changed} onComplete={finished} />
  <p data-log>value: {code === "" ? "(empty)" : code}</p>
  <p data-log>completed: {completed}</p>
</div>
