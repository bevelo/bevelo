// The compound parts `Progress` and `Meter` share on Vue: the root provides its
// handle and the readout state, and each part renders the primitive's own part
// (or, for the readout, a plain span) from the nearest root.
//
// @stable — follows semver.

import { defineComponent, h, inject, provide } from "vue";
import type { InjectionKey } from "vue";
import type { HeadlessHandle } from "./headless";
import { renderPart } from "./headless";

/** What a progress bar's or meter's readout knows when the host renders it. */
export interface GaugePartState {
  /** The value the host passed; undefined while a progress bar is indeterminate. */
  readonly value: number | undefined;
  readonly min: number;
  readonly max: number;
  /** The share of the range, 0..100; undefined while indeterminate. */
  readonly percent: number | undefined;
  /** The value text: `valueText`, `format`/`getValueLabel`, or the rounded percentage. */
  readonly text: string;
  /** Progress only: where the bar stands. */
  readonly status?: "indeterminate" | "progress" | "complete";
}

interface GaugeScope {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly handle: HeadlessHandle<any, any, any>;
  readonly state: () => GaugePartState;
}

const GaugeKey: InjectionKey<GaugeScope> = Symbol("bevelo-gauge");

/** Makes a root's handle and readout state available to the parts inside it. */
export function provideGauge(scope: GaugeScope): void {
  provide(GaugeKey, scope);
}

function useGauge(part: string): GaugeScope {
  const scope = inject(GaugeKey, undefined);
  if (scope === undefined) {
    throw new Error(`${part} must be placed inside a Progress or Meter with slot content.`);
  }
  return scope;
}

/** Creates the four parts under a component's own names. */
export function createGaugeParts(component: "Progress" | "Meter") {
  const Label = defineComponent({
    name: `${component}Label`,
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      const scope = useGauge(`${component}Label`);
      return () => renderPart(scope.handle, "label", { ...attrs }, slots.default?.());
    },
  });

  const Track = defineComponent({
    name: `${component}Track`,
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      const scope = useGauge(`${component}Track`);
      return () => renderPart(scope.handle, "track", { ...attrs }, slots.default?.());
    },
  });

  // The indicator is sized from the share here, because a stylesheet cannot
  // turn `data-percent` into a width.
  const Indicator = defineComponent({
    name: `${component}Indicator`,
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      const scope = useGauge(`${component}Indicator`);
      return () => {
        const percent = scope.state().percent;
        const width = percent === undefined ? [] : [{ width: `${percent}%` }];
        return renderPart(
          scope.handle,
          "bar",
          { ...attrs, style: [...width, attrs.style] },
          slots.default?.(scope.state()),
        );
      };
    },
  });

  const Value = defineComponent({
    name: `${component}Value`,
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      const scope = useGauge(`${component}Value`);
      return () => {
        const state = scope.state();
        return h("span", { "data-part": "value", ...attrs }, slots.default?.(state) ?? state.text);
      };
    },
  });

  return { Label, Track, Indicator, Value };
}
