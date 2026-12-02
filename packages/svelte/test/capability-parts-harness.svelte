<script lang="ts">
  // Host-placed compositions over the generic parts surface, one per component
  // the capability suite drives.
  import {
    accordionPrimitive,
    bindSegmentedIndicator,
    collapsiblePrimitive,
    resizablePrimitive,
    segmentedControlPrimitive,
    tabsPrimitive,
    timelinePrimitive,
    toggleGroupPrimitive,
  } from "@bevelo/core";
  import PartsRoot from "../src/parts-root.svelte";
  import PartsPart from "../src/parts-part.svelte";

  let { kind, options = {} }: { kind: string; options?: Record<string, unknown> } = $props();
</script>

{#if kind === "collapsible"}
  <PartsRoot factory={collapsiblePrimitive} {...options}>
    <PartsPart factory={collapsiblePrimitive} name="trigger" class="mine">Toggle</PartsPart>
    <PartsPart factory={collapsiblePrimitive} name="panel">Content</PartsPart>
  </PartsRoot>
{:else if kind === "accordion"}
  <PartsRoot factory={accordionPrimitive} {...options}>
    <PartsPart factory={accordionPrimitive} name="item" index={0}>
      <h4><PartsPart factory={accordionPrimitive} name="trigger" index={0}><em>Rich A</em></PartsPart></h4>
      <PartsPart factory={accordionPrimitive} name="panel" index={0}>Composed body</PartsPart>
    </PartsPart>
  </PartsRoot>
{:else if kind === "tabs"}
  <PartsRoot factory={tabsPrimitive} {...options}>
    <PartsPart factory={tabsPrimitive} name="list">
      <PartsPart factory={tabsPrimitive} name="tab" index={0}><strong>First</strong></PartsPart>
      <PartsPart factory={tabsPrimitive} name="tab" index={1}>Second</PartsPart>
      <PartsPart factory={tabsPrimitive} name="indicator" />
    </PartsPart>
    <PartsPart factory={tabsPrimitive} name="panel" index={0}>Panel one</PartsPart>
    <PartsPart factory={tabsPrimitive} name="panel" index={1}>Panel two</PartsPart>
  </PartsRoot>
{:else if kind === "segmented-control"}
  <PartsRoot factory={segmentedControlPrimitive} {...options}>
    <PartsPart factory={segmentedControlPrimitive} name="control-item" index={0}><i>L</i></PartsPart>
    <PartsPart factory={segmentedControlPrimitive} name="control-item" index={1}><i>G</i></PartsPart>
    <span {@attach bindSegmentedIndicator} data-part="indicator" aria-hidden="true"></span>
  </PartsRoot>
{:else if kind === "toggle-group"}
  <PartsRoot factory={toggleGroupPrimitive} {...options}>
    <PartsPart factory={toggleGroupPrimitive} name="toggle" index={0}><b>B</b></PartsPart>
    <PartsPart factory={toggleGroupPrimitive} name="toggle" index={1}><i>I</i></PartsPart>
  </PartsRoot>
{:else if kind === "resizable"}
  <PartsRoot factory={resizablePrimitive} {...options}>
    <PartsPart factory={resizablePrimitive} name="panel" index={0}>Navigation</PartsPart>
    <PartsPart factory={resizablePrimitive} name="handle" index={0}><span class="grip"></span></PartsPart>
    <PartsPart factory={resizablePrimitive} name="panel" index={1}>Main</PartsPart>
  </PartsRoot>
{:else if kind === "timeline"}
  <PartsRoot factory={timelinePrimitive} {...options}>
    <PartsPart factory={timelinePrimitive} name="item" index={1}>
      <PartsPart factory={timelinePrimitive} name="title" index={1}><strong>Out</strong></PartsPart>
    </PartsPart>
  </PartsRoot>
{/if}
