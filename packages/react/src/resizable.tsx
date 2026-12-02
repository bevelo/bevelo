/**
 * @stable
 */
import { Children, createContext, createElement, isValidElement, useContext, useMemo } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import type { PrimitiveResizableOptions } from "@bevelo/core/primitives/resizable";
import { isDescriptionList } from "@bevelo/core";
import type { Child, Description, PrimitiveOptions, ResizablePanel as ResizablePanelData } from "@bevelo/core";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { renderElement, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";
import * as ResizableParts from "./resizable-parts";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** Custom persistence adapter supported by `<Resizable storage={...} />`. */
export interface ResizableStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Returns the standard storage key for persisting a resizable group's sizes. */
export function resizableStorageKey(id: string): string {
  return `bevelo:resizable:${id}`;
}

export interface ResizableController {
  sizes(): readonly number[];
  getLayout(): readonly number[];
  resize(sizesOrPanelId: readonly number[] | string, size?: number | string): void;
  collapse(panelId: string): void;
  expand(panelId: string): void;
  isCollapsed(panelId: string): boolean;
}

/** Creates an imperative controller for a `Resizable` group. */
export function createResizableController(): Controller<ResizableController> {
  return createController<ResizableController>();
}

/**
 * The resizable wrapper is headless: the primitive owns the percentage list,
 * the pair limits, the separator ARIA range and the pointer/keyboard gestures;
 * this file only places the panels and separators the host described.
 *
 * Props this wrapper gained when it moved to the primitive: `ref` (the group
 * element), `className`/`style`/`id` and `data-*`/`aria-*` on the group, and
 * `render` (replace the group element). The old container adapter dropped them.
 */
export type ResizableProps = {
  /** Axis the panels are laid out along. */
  direction?: "horizontal" | "vertical";
  /** Alias for `direction`. */
  orientation?: "horizontal" | "vertical";
  /** The panels, in render order. At least two makes separators meaningful. */
  panels?: readonly ResizablePanelData[];
  /** Uncontrolled starting percentages. */
  defaultLayout?: readonly number[];
  /** Controlled layout percentages. */
  layout?: readonly number[];
  /** Controlled or uncontrolled storage persistence id. */
  storageId?: string;
  /** Persistence key alias. */
  autoSaveId?: string;
  /** Storage adapter used with `autoSaveId` / `storageId`. */
  storage?: ResizableStorage;
  /** Keyboard step increments. */
  step?: number;
  largeStep?: number;
  controller?: Controller<ResizableController>;
  /** Refuses drags and key moves; the separators leave the tab path. */
  disabled?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /** Reports the sizes, in percent, after a gesture commits. */
  onResize?: (sizes: number[]) => void;
  onLayoutChange?: (layout: number[], details: { readonly reason: string }) => void;
  onLayoutCommit?: (layout: number[], details: { readonly reason: string }) => void;
  /** One entry per panel, by index: the panel's content. */
  children?: ReactNode | readonly Child[];
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replace the group's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ResizableHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/**
 * The panels a host with none gave. A module-level array, not an inline `[]`:
 * the adapter resends options on every render, and a fresh array identity would
 * read as a change on every render and re-notify forever.
 */
const EMPTY_PANELS: readonly ResizablePanelData[] = [];
const ResizableCompoundContext = createContext<{ readonly handle: ResizableHandle; readonly panelIndex: Map<unknown, number> } | null>(null);

/** Whether this value is the description list the components have always taken. */
/** The host's children as one node per panel, description trees converted. */
function panelContent(children: ReactNode | readonly Child[] | undefined): ReactNode[] {
  if (children === undefined) return [];
  if (isDescriptionList(children)) {
    return (children as readonly Child[]).map((child, index) => descriptionNode(child as Description, index));
  }
  return Children.toArray(children);
}

/** One panel: a component so the hook count follows this panel, not the group. */
function ResizablePanelAt(props: {
  readonly handle: ResizableHandle;
  readonly index: number;
  readonly content: ReactNode;
  readonly hostProps?: Record<string, unknown> | undefined;
}): ReactNode {
  const { content, hostProps } = props;
  return usePart(
    props.handle,
    "panel",
    {
      ...hostProps,
      ...(content === undefined ? {} : { children: content }),
    },
    undefined,
    { index: props.index },
  );
}

/** One separator: the part carries the range and both gestures. */
function ResizableHandleAt(props: {
  readonly handle: ResizableHandle;
  readonly index: number;
  readonly hostProps?: Record<string, unknown> | undefined;
}): ReactNode {
  return usePart(props.handle, "handle", props.hostProps ?? {}, undefined, { index: props.index });
}

function hasResizableParts(children: ReactNode): boolean {
  return Children.toArray(children).some(
    (c) => isValidElement(c) && (c.type === ResizablePanel || c.type === ResizableHandle),
  );
}

function toNumericSize(val: unknown): number | undefined {
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const parsed = Number.parseFloat(val);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function Resizable(props: ResizableProps): ReactNode {
  const {
    direction: directionProp = "horizontal",
    orientation,
    panels: panelsProp,
    defaultLayout: _defaultLayout,
    layout: _layout,
    disabled = false,
    label = "",
    onResize,
    onLayoutChange: _onLayoutChange,
    onLayoutCommit: _onLayoutCommit,
    children,
    render,
    ref,
    controller,
    storageId: _sid,
    autoSaveId: _aid,
    storage: _storage,
    step: _step,
    largeStep: _largeStep,
    className,
    style,
    ...element
  } = props;
  const direction = orientation ?? directionProp;

  const isCompound = panelsProp === undefined && hasResizableParts(children as ReactNode);
  const panels = useMemo<readonly ResizablePanelData[]>(() => {
    if (panelsProp !== undefined) return panelsProp;
    if (!isCompound) return EMPTY_PANELS;
    const panelChildren = Children.toArray(children as ReactNode).filter(
      (child): child is ReactElement<Record<string, unknown>> =>
        isValidElement(child) && child.type === ResizablePanel,
    );
    const explicitSum = panelChildren.reduce(
      (sum, child) => sum + (toNumericSize(child.props["defaultSize"]) ?? 0),
      0,
    );
    const unspecifiedCount = panelChildren.filter(
      (c) => toNumericSize(c.props["defaultSize"]) === undefined,
    ).length;
    const fallbackSize =
      unspecifiedCount > 0 ? Math.max(10, (100 - explicitSum) / unspecifiedCount) : 50;
    const out: ResizablePanelData[] = panelChildren.map((child, i) => {
      const p = child.props;
      const ds = toNumericSize(p["defaultSize"]);
      const mins = toNumericSize(p["minSize"]);
      const maxs = toNumericSize(p["maxSize"]);
      return {
        id: typeof p["id"] === "string" ? p["id"] : `panel-${i}`,
        defaultSize: ds ?? fallbackSize,
        ...(mins !== undefined ? { min: mins } : {}),
        ...(maxs !== undefined ? { max: maxs } : {}),
      };
    });
    return out;
  }, [panelsProp, isCompound, children]);

  const emitResize =
    onResize || _onLayoutChange || _onLayoutCommit
      ? (sizes: number[]) => {
          onResize?.(sizes);
          const details = { reason: "drag" };
          if (_onLayoutChange) {
            if (_onLayoutChange.length > 1) _onLayoutChange(sizes, details);
            else (_onLayoutChange as (l: number[]) => void)(sizes);
          }
          if (_onLayoutCommit) {
            if (_onLayoutCommit.length > 1) _onLayoutCommit(sizes, details);
            else (_onLayoutCommit as (l: number[]) => void)(sizes);
          }
        }
      : undefined;

  const handle = usePrimitive(resizablePrimitive, {
    direction,
    panels,
    disabled,
    label,
    ...(emitResize === undefined ? {} : { onResize: emitResize }),
  } as Partial<PrimitiveResizableOptions>);

  const rawApi = handle.api as unknown as { sizes(): readonly number[]; resize(sizes: readonly number[]): void };
  const controllerApi = useMemo<ResizableController>(
    () => ({
      sizes: () => rawApi.sizes(),
      getLayout: () => rawApi.sizes(),
      resize: (sizesOrId, size) => {
        if (Array.isArray(sizesOrId)) {
          rawApi.resize(sizesOrId);
          return;
        }
        if (typeof sizesOrId === "string" && size !== undefined) {
          const target = toNumericSize(size);
          const idx = panels.findIndex((p) => p.id === sizesOrId);
          if (idx !== -1 && target !== undefined) {
            const cur = [...rawApi.sizes()];
            const delta = target - (cur[idx] ?? 0);
            cur[idx] = target;
            const neighbor = idx + 1 < cur.length ? idx + 1 : Math.max(0, idx - 1);
            if (neighbor !== idx) cur[neighbor] = Math.max(0, (cur[neighbor] ?? 0) - delta);
            rawApi.resize(cur);
          }
        }
      },
      collapse: (panelId) => {
        const idx = panels.findIndex((p) => p.id === panelId);
        if (idx === -1) return;
        const cur = [...rawApi.sizes()];
        const delta = cur[idx] ?? 0;
        cur[idx] = 0;
        const neighbor = idx + 1 < cur.length ? idx + 1 : Math.max(0, idx - 1);
        if (neighbor !== idx) cur[neighbor] = (cur[neighbor] ?? 0) + delta;
        rawApi.resize(cur);
      },
      expand: (panelId) => {
        const idx = panels.findIndex((p) => p.id === panelId);
        if (idx === -1) return;
        const target = panels[idx]?.defaultSize ?? 30;
        const cur = [...rawApi.sizes()];
        const delta = target - (cur[idx] ?? 0);
        cur[idx] = target;
        const neighbor = idx + 1 < cur.length ? idx + 1 : Math.max(0, idx - 1);
        if (neighbor !== idx) cur[neighbor] = Math.max(0, (cur[neighbor] ?? 0) - delta);
        rawApi.resize(cur);
      },
      isCollapsed: (panelId) => {
        const idx = panels.findIndex((p) => p.id === panelId);
        return idx !== -1 && (rawApi.sizes()[idx] ?? 0) <= 1;
      },
    }),
    [rawApi, panels],
  );
  useControllerAttach(controller, controllerApi);

  const currentSizes = rawApi.sizes();

  if (isCompound) {
    let pIdx = 0;
    let hIdx = 0;
    const nodes = Children.toArray(children as ReactNode).map((child, i) => {
      if (!isValidElement(child)) return child;
      const el = child as ReactElement<Record<string, unknown>>;
      if (el.type === ResizablePanel) {
        const index = pIdx++;
        const {
          defaultSize: _ds,
          minSize: _mns,
          maxSize: _mxs,
          collapsible: _col,
          collapsedSize: _cs,
          id: _pid,
          children: panelContentNodes,
          ...panelRest
        } = el.props as Record<string, unknown>;
        const sizeVal = currentSizes[index] ?? panels[index]?.defaultSize ?? 50;
        const resolvedBody =
          typeof panelContentNodes === "function"
            ? (panelContentNodes as (s: { readonly size: number; readonly collapsed: boolean }) => ReactNode)({
                size: sizeVal,
                collapsed: sizeVal <= 1,
              })
            : (panelContentNodes as ReactNode);
        return createElement(ResizablePanelAt, {
          key: el.key ?? `p-${i}`,
          handle: handle as unknown as ResizableHandle,
          index,
          content: resolvedBody,
          hostProps: panelRest,
        });
      }
      if (el.type === ResizableHandle) {
        const index = hIdx++;
        const {
          disabled: _hDisabled,
          render: _hRender,
          children: hChildren,
          ...hRest
        } = el.props as Record<string, unknown>;
        const resolvedHChildren =
          typeof hChildren === "function"
            ? (hChildren as (s: { readonly dragging: boolean; readonly focused: boolean }) => ReactNode)({
                dragging: false,
                focused: false,
              })
            : (hChildren as ReactNode);
        return createElement(ResizableHandleAt, {
          key: el.key ?? `h-${i}`,
          handle: handle as unknown as ResizableHandle,
          index,
          hostProps: {
            ...hRest,
            ...(resolvedHChildren !== undefined ? { children: resolvedHChildren } : {}),
          },
        });
      }
      return child;
    });
    return usePart(
      handle,
      "root",
      { ...element, className, style, ref, children: nodes },
      render as never,
    );
  }

  const content = panelContent(children);
  const parts: ReactNode[] = [];
  panels.forEach((panel, index) => {
    if (index > 0) {
      parts.push(
        createElement(ResizableHandleAt, {
          key: "separator:" + String(index - 1),
          handle: handle as unknown as ResizableHandle,
          index: index - 1,
        }),
      );
    }
    parts.push(
      createElement(ResizablePanelAt, {
        key: "panel:" + panel.id,
        handle: handle as unknown as ResizableHandle,
        index,
        content: content[index],
      }),
    );
  });

  return usePart(
    handle,
    "root",
    { ...element, className, style, ref, children: parts },
    render as never,
  );
}

export function ResizablePanel(
  props: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
    readonly defaultSize?: number | string | undefined;
    readonly minSize?: number | string | undefined;
    readonly maxSize?: number | string | undefined;
    readonly collapsible?: boolean | undefined;
    readonly collapsedSize?: number | string | undefined;
    readonly children?:
      | ReactNode
      | ((state: { readonly size: number; readonly collapsed: boolean }) => ReactNode);
  },
): ReactNode {
  const { defaultSize: _d, minSize: _mn, maxSize: _mx, collapsible: _c, collapsedSize: _cs, children, ...rest } = props;
  const ctx = useContext(ResizableCompoundContext);
  if (ctx === null) {
    return ResizableParts.ResizablePanel({
      ...rest,
      children: typeof children === "function" ? children({ size: 50, collapsed: false }) : children,
    } as never);
  }
  return createElement(
    "div",
    { "data-part": "panel", ...rest },
    typeof children === "function" ? children({ size: 50, collapsed: false }) : children,
  );
}

export function ResizableHandle(
  props: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
    readonly disabled?: boolean | undefined;
    readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | ReactElement | undefined;
    readonly children?:
      | ReactNode
      | ((state: { readonly dragging: boolean; readonly focused: boolean }) => ReactNode);
  },
): ReactNode {
  const { disabled: _d, render, children, ...rest } = props;
  const ctx = useContext(ResizableCompoundContext);
  const content =
    typeof children === "function" ? children({ dragging: false, focused: false }) : children;
  if (ctx === null) {
    return renderElement(
      "div",
      { "data-part": "handle", ...rest, ...(content !== undefined ? { children: content } : {}) } as never,
      render as never,
    );
  }
  return renderElement(
    "div",
    { "data-part": "handle", ...rest, ...(content !== undefined ? { children: content } : {}) } as never,
    render as never,
  );
}

export { ResizableRoot, ResizableSurface } from "./resizable-parts";
export type { ResizableRootProps } from "./resizable-parts";
