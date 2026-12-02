<!--
  The Svelte port of components/otp-input/react/readonly.tsx (otp-input-readonly): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { OtpInput } from "@bevelo/svelte";
</script>

<div class="stack">
  <OtpInput value="482915" readOnly label="Code sent to your phone" />
  <p class="muted">
    Typing, Backspace and paste are refused; the cells keep their tab stop and carry
    aria-readonly.
  </p>
</div>
