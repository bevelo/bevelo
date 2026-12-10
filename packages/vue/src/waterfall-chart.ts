// The Vue adapter for `WaterfallChart`: the primitive
// owns the expansion/selection machine, the visible run and the axis math;
// the dom roving owns focus; Vue owns the rows.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { VNodeChild } from "vue";
import { waterfallChartPrimitive } from "@bevelo/core/primitives/waterfall-chart";
import type { PrimitiveWaterfallChartApi, PrimitiveWaterfallChartIndicatorPartState, WaterfallSpan } from "@bevelo/core/primitives/waterfall-chart";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNode } from "./describe";
import { vueOptions } from "./options";
import { hostAttrs } from "./vue-helpers";

const schema = vueOptions(waterfallChartPrimitive, {
  modelValue: ["selectedId", "onSelect"],
  selectedId: ["selectedId", "onSelect"],
  expanded: ["expanded", "onExpandedChange"],
});

const NO_SPANS: readonly WaterfallSpan[] = Object.freeze([]);

export const WaterfallChart = defineComponent({
  name: "WaterfallChart",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(waterfallChartPrimitive, schema.bind(props, () => ({
      spans: (props.spans as readonly WaterfallSpan[] | undefined) ?? NO_SPANS,
      expanded: props.expanded as readonly string[] | undefined,
      defaultExpanded: props.defaultExpanded as readonly string[] | undefined,
      label: props.label ?? "Spans",
      emptyLabel: props.emptyLabel ?? "No spans",
      maxTicks: props.maxTicks ?? 5,
    })));
    const api = handle.api as PrimitiveWaterfallChartApi;
    expose({ api });

    const stateOf = <State extends object = Record<string, unknown>>(
      name: string,
      address?: { index: number },
    ): Partial<State> => {
      return (handle.part(name, address)?.state ?? {}) as Partial<State>;
    };

    return () => {
      void handle.revision.value;
      const ids = api.visibleIds();
      const rows: VNodeChild[] = [];
      for (let index = 0; index < ids.length; index += 1) {
        const address = { index };
        const icon = stateOf<PrimitiveWaterfallChartIndicatorPartState>("indicator", address).icon;
        const indicator = renderPart(
          handle,
          "indicator",
          {
            key: `i${index}`,
            onClick: (event: { stopPropagation(): void }) => {
              event.stopPropagation();
            },
          },
          icon !== undefined ? [descriptionNode(icon, 0)] : undefined,
          address,
        );
        const label = renderPart(handle, "label", { key: `l${index}` }, String(stateOf("label", address)["label"] ?? ""), address);
        const rowHeader = renderPart(handle, "row-header", { key: `rh${index}` }, [indicator, label], address);
        const cell = renderPart(handle, "cell", { key: `c${index}` }, String(stateOf("cell", address)["label"] ?? ""), address);
        const bar = renderPart(handle, "bar", { key: `b${index}` }, undefined, address);
        rows.push(
          renderPart(handle, "row", { key: ids[index] ?? String(index) }, [
            h(Fragment, null, [rowHeader, cell, bar]),
          ], address),
        );
      }

      const tickCount = Number(handle.part("axis")?.state["tickCount"] ?? 0);
      const ticks: VNodeChild[] = [];
      for (let index = 0; index < tickCount; index += 1) {
        ticks.push(
          renderPart(handle, "tick", { key: "tick:" + String(index) }, String(stateOf("tick", { index })["label"] ?? ""), { index }),
        );
      }
      const mark = renderPart(handle, "mark", { key: "mark" }, String(stateOf("mark")["label"] ?? ""));
      const axis = renderPart(handle, "axis", { key: "axis" }, [
        h(Fragment, null, [...(ticks), mark]),
      ]);
      const labelHeader = renderPart(handle, "column-header", { key: "ch0" }, String(stateOf("column-header", { index: 0 })["label"] ?? ""), { index: 0 });
      const axisHeader = renderPart(handle, "column-header", { key: "ch1" }, [axis], { index: 1 });
      const header = renderPart(handle, "header-row", { key: "header" }, [
        h(Fragment, null, [labelHeader, axisHeader]),
      ]);
      const emptyLabel = String(stateOf("empty")["label"] ?? "");
      const empty = renderPart(handle, "empty", { key: "empty" }, [
        h("span", { role: "status" }, emptyLabel),
      ]);

      const host = hostAttrs(attrs);
      return renderPart(handle, "root", host, [
        h(Fragment, null, [header, ...(rows), empty]),
      ]);
    };
  },
});

/** Props for `WaterfallChart`. */
export type WaterfallChartProps = InstanceType<typeof WaterfallChart>["$props"];
