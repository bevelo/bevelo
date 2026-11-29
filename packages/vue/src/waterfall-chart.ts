// The Vue adapter for `WaterfallChart` on the headless path: the primitive
// owns the expansion/selection machine, the visible run and the axis math;
// the dom roving owns focus; Vue owns the rows.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, watchPostEffect } from "vue";
import { waterfallChartPrimitive } from "@ui-kit/core/primitives/waterfall-chart";
import type { WaterfallSpan } from "@ui-kit/core/primitives/waterfall-chart";
import { createWaterfallChartRoving, inputTargetWithin } from "@ui-kit/dom";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNode } from "./describe";

const NO_SPANS: readonly WaterfallSpan[] = Object.freeze([]);

export const WaterfallChart = defineComponent({
  name: "WaterfallChart",
  inheritAttrs: false,
  props: {
    spans: { type: Array, required: false },
    selectedId: { type: String, required: false },
    defaultSelectedId: { type: String, required: false },
    expanded: { type: Array, required: false },
    defaultExpanded: { type: Array, required: false },
    label: { type: String, required: false },
    emptyLabel: { type: String, required: false },
    maxTicks: { type: Number, required: false },
    format: { type: Function, required: false },
  },
  setup(props, { attrs }) {
    const roving = createWaterfallChartRoving();
    const handle = usePrimitive(waterfallChartPrimitive, () => ({
      spans: (props.spans as readonly WaterfallSpan[] | undefined) ?? NO_SPANS,
      selectedId: props.selectedId,
      defaultSelectedId: props.defaultSelectedId,
      onSelect: attrs["onSelect"],
      expanded: props.expanded as readonly string[] | undefined,
      defaultExpanded: props.defaultExpanded as readonly string[] | undefined,
      onExpandedChange: attrs["onExpandedChange"],
      label: props.label ?? "Spans",
      emptyLabel: props.emptyLabel ?? "No spans",
      maxTicks: props.maxTicks ?? 5,
      format: props.format,
      roving,
      inputFromToggle: (input: unknown) => inputTargetWithin(input, "[data-toggle]"),
    }));
    const api = handle.api as {
      attach(node: HTMLElement | null): void;
      sync(): void;
      visibleIds(): readonly string[];
    };

    watchPostEffect(() => {
      void handle.revision.value;
      api.sync();
    });

    const stateOf = (name: string, address?: { index: number }): Record<string, unknown> => {
      return (handle.part(name as never, address as never)?.state ?? {}) as Record<string, unknown>;
    };

    return () => {
      void handle.revision.value;
      const ids = api.visibleIds();
      const rows: unknown[] = [];
      for (let index = 0; index < ids.length; index += 1) {
        const address = { index };
        const icon = stateOf("indicator", address)["icon"];
        const indicator = renderPart(
          handle as never,
          "indicator",
          {
            key: `i${index}`,
            onClick: (event: { stopPropagation(): void }) => {
              event.stopPropagation();
            },
          },
          icon !== undefined ? [descriptionNode(icon as never, 0) as never] : undefined,
          address,
        );
        const label = renderPart(handle as never, "label", { key: `l${index}` }, String(stateOf("label", address)["label"] ?? ""), address);
        const rowHeader = renderPart(handle as never, "row-header", { key: `rh${index}` }, [indicator, label], address);
        const cell = renderPart(handle as never, "cell", { key: `c${index}` }, String(stateOf("cell", address)["label"] ?? ""), address);
        const bar = renderPart(handle as never, "bar", { key: `b${index}` }, undefined, address);
        rows.push(
          renderPart(handle as never, "row", { key: ids[index] ?? String(index) }, [
            h(Fragment, null, [rowHeader, cell, bar] as never),
          ], address),
        );
      }

      const tickCount = Number(handle.part("axis" as never)?.state["tickCount"] ?? 0);
      const ticks: unknown[] = [];
      for (let index = 0; index < tickCount; index += 1) {
        ticks.push(
          renderPart(handle as never, "tick", { key: "tick:" + String(index) }, String(stateOf("tick", { index })["label"] ?? ""), { index }),
        );
      }
      const mark = renderPart(handle as never, "mark", { key: "mark" }, String(stateOf("mark")["label"] ?? ""));
      const axis = renderPart(handle as never, "axis", { key: "axis" }, [
        h(Fragment, null, [...(ticks as never[]), mark] as never),
      ]);
      const labelHeader = renderPart(handle as never, "column-header", { key: "ch0" }, String(stateOf("column-header", { index: 0 })["label"] ?? ""), { index: 0 });
      const axisHeader = renderPart(handle as never, "column-header", { key: "ch1" }, [axis], { index: 1 });
      const header = renderPart(handle as never, "header-row", { key: "header" }, [
        h(Fragment, null, [labelHeader, axisHeader] as never),
      ]);
      const emptyLabel = String(stateOf("empty")["label"] ?? "");
      const empty = renderPart(handle as never, "empty", { key: "empty" }, [
        h("span", { role: "status" }, emptyLabel),
      ]);

      const host: Record<string, unknown> = {
        ref: (node: unknown) => {
          api.attach(node instanceof HTMLElement ? node : null);
        },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onSelect" || key === "onExpandedChange" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [header, ...(rows as never[]), empty] as never),
      ]);
    };
  },
});

/** Props for `WaterfallChart`. */
export type WaterfallChartProps = InstanceType<typeof WaterfallChart>["$props"];
