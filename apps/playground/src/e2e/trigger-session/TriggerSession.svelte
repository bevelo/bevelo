<script lang="ts">
  import Composer from "./Composer.svelte";
  import { triggerMenuFixture as fixture, triggerMenuOptions } from "../../../../../e2e/conformance/fixtures/trigger-menu";

  let action = $state("");
  let open = $state("");
  let submitted = $state("");
  const options = triggerMenuOptions();
</script>

<div class="fixture e2e-trigger-fixture">
  <button type="button">Before</button>
  <form
    aria-label={fixture.formLabel}
    onsubmit={(event) => {
      event.preventDefault();
      submitted = String(new FormData(event.currentTarget).get("message"));
    }}
  >
    <Composer name={fixture.label} reportAction={(value) => (action = value)} reportOpen={(value) => (open = value)} />
    {#if options.twice}
      <Composer name="Second" reportAction={(value) => (action = value)} reportOpen={(value) => (open = value)} />
    {/if}
    <button type="submit">{fixture.submit}</button>
  </form>
  <button type="button">After</button>
  <output role="status" aria-label="Last action">{action}</output>
  <output role="status" aria-label="Open">{open}</output>
  <output role="status" aria-label="Submitted">{submitted}</output>
</div>
