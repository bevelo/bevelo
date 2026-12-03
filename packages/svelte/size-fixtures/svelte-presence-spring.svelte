<!--
  Size fixture and example: a sheet that stays mounted through its exit, driven by a spring
  instead of CSS. The runner writes a progress value the stylesheet maps to opacity and offset;
  reopening mid-exit retargets the moving spring.
-->
<script lang="ts">
  import { springRunner } from "@bevelo/motion/spring-value";
  import { usePresence } from "../src/presence.svelte.js";

  let open = $state(false);
  const runner = springRunner({
    write: (el, progress) => (el as HTMLElement).style.setProperty("--progress", `${progress}`),
    spring: { stiffness: 320, damping: 30 },
  });
  const sheet = usePresence(() => open, () => ({ runner }));
</script>

<button type="button" aria-expanded={open} onclick={() => (open = !open)}>Details</button>
{#if sheet.mounted}
  <section {@attach sheet.attach} data-state={sheet.state} class="sheet" style="opacity: var(--progress, 0)">
    Shipping in two days.
  </section>
{/if}
