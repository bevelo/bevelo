// The compound parts `Progress` and `Meter` share on Solid: the root provides
// its handle and the readout state, and each part renders the primitive's own
// part (or, for the readout, a plain span) from the nearest root.
//
// @stable — follows semver.

import { createContext, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { usePart } from "./headless";
import type { HeadlessHandle } from "./headless";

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

type GaugeHandle = HeadlessHandle<never, unknown, unknown>;

interface GaugeScope {
  readonly handle: GaugeHandle;
  readonly state: () => GaugePartState;
}

const GaugeContext = createContext<GaugeScope | undefined>();

function useGauge(part: string): GaugeScope {
  const scope = useContext(GaugeContext);
  if (scope === undefined) {
    throw new Error(`<${part}> must be rendered inside a <Progress> or <Meter> with children.`);
  }
  return scope;
}

interface RootProps {
  readonly scope: GaugeScope;
  readonly host: () => Record<string, unknown>;
  readonly content: () => unknown;
}

/**
 * The root part, created under the provider: reading the host's children
 * creates their part components, and they need the provider to exist by then.
 */
function GaugeRoot(props: RootProps): JSX.Element {
  // The content goes in as an accessor, so Solid inserts it once under this
  // owner instead of re-creating the host's parts on every attribute change.
  return usePart(props.scope.handle as never, "root", () => ({ ...props.host(), children: props.content }));
}

/** Renders the root with its scope provided; `content` is read inside the provider. */
export function GaugeProvider(props: RootProps): JSX.Element {
  return (
    <GaugeContext.Provider value={props.scope}>
      <GaugeRoot scope={props.scope} host={props.host} content={props.content} />
    </GaugeContext.Provider>
  );
}

/** The props a label or track part takes. */
export type GaugePartProps = Record<string, unknown> & { children?: JSX.Element };

/** The props the indicator takes: its style merges under the computed width. */
export type GaugeIndicatorProps = Record<string, unknown> & {
  style?: JSX.CSSProperties;
  children?: JSX.Element;
};

/** The props the readout takes: content, or a function of the part state. */
export type GaugeValueProps = Record<string, unknown> & {
  children?: JSX.Element | ((state: GaugePartState) => JSX.Element);
};

/** Creates the four parts under a component's own names. */
export function createGaugeParts(component: "Progress" | "Meter") {
  function Label(props: GaugePartProps): JSX.Element {
    const scope = useGauge(`${component}Label`);
    return usePart(scope.handle as never, "label", () => ({ ...props }));
  }

  function Track(props: GaugePartProps): JSX.Element {
    const scope = useGauge(`${component}Track`);
    return usePart(scope.handle as never, "track", () => ({ ...props }));
  }

  // Sized from the share here, because a stylesheet cannot turn
  // `data-percent` into a width.
  function Indicator(props: GaugeIndicatorProps): JSX.Element {
    const scope = useGauge(`${component}Indicator`);
    const [local, rest] = splitProps(props, ["style"]);
    return usePart(scope.handle as never, "bar", () => {
      const percent = scope.state().percent;
      return {
        ...rest,
        style: percent === undefined ? local.style : { width: `${percent}%`, ...local.style },
      };
    });
  }

  function Value(props: GaugeValueProps): JSX.Element {
    const scope = useGauge(`${component}Value`);
    const [local, rest] = splitProps(props, ["children"]);
    const content = (): JSX.Element => {
      const children = local.children;
      if (typeof children === "function") return (children as (state: GaugePartState) => JSX.Element)(scope.state());
      return children ?? scope.state().text;
    };
    return (
      <span data-part="value" {...rest}>
        {content()}
      </span>
    );
  }

  return { Label, Track, Indicator, Value };
}
