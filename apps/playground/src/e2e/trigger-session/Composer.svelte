<script lang="ts">
  import {
    TriggerMenu,
    TriggerMenuContent,
    TriggerMenuEmpty,
    TriggerMenuHint,
    TriggerMenuInput,
    TriggerMenuItem,
    TriggerMenuList,
    TriggerMenuStatus,
  } from "@bevelo/svelte";
  import {
    fixtureTriggers,
    selectAction,
    triggerMenuFixture as fixture,
    triggerMenuOptions,
  } from "../../../../../e2e/conformance/fixtures/trigger-menu";

  let {
    name,
    reportAction,
    reportOpen,
  }: {
    name: string;
    reportAction: (value: string) => void;
    reportOpen: (value: string) => void;
  } = $props();

  const options = triggerMenuOptions();
  const triggers = fixtureTriggers();
</script>

<TriggerMenu
  {triggers}
  autoHighlight={options.autoHighlight}
  onOpenChange={(open, details) => reportOpen(`${open}:${details?.reason ?? "unknown"}`)}
  onSelect={(value, details) => reportAction(selectAction(value, details.arguments))}
>
  <label class="label" for={`${name}-field`}>{name}</label>
  <TriggerMenuInput
    id={`${name}-field`}
    name="message"
    class="e2e-trigger-input"
    aria-label={name}
    multiline={!options.input}
  />
  <TriggerMenuHint class="e2e-trigger-hint" />
  <TriggerMenuStatus class="e2e-trigger-status" />
  <TriggerMenuContent class="e2e-trigger-popup">
    {#if options.empty}
      <TriggerMenuEmpty class="e2e-trigger-empty">{fixture.empty}</TriggerMenuEmpty>
    {/if}
    <TriggerMenuList>
      {#snippet children(state)}
        {#each state.items as item (item.value)}
          <TriggerMenuItem value={item.value} label={item.label} disabled={item.disabled ?? false} class="e2e-trigger-item">
            {item.label}
          </TriggerMenuItem>
        {/each}
      {/snippet}
    </TriggerMenuList>
  </TriggerMenuContent>
</TriggerMenu>
