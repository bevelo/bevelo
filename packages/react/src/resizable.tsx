/**
 * @stable
 */
import { Children, createContext, createElement, isValidElement, useContext, useId, useMemo } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import type { PrimitiveResizableOptions } from "@bevelo/core/primitives/resizable";
import { isDescriptionList } from "@bevelo/core";
import type { Child, Description, PrimitiveOptions, ResizablePanel as ResizablePanelData } from "@bevelo/core";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs, renderElement, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";
import * as ResizableParts from "./resizable-parts";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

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
 * `ref` receives the group element; `className`/`style`/`id` and
 * `data-*`/`aria-*` land on the group; `render` replaces the group element.
 */
export type ResizableProps = {
  /** Axis the panels are laid out along. */
  direction?: "horizontal" | "vertical";
  /** The panels, in render order. At least two makes separators meaningful. */
  panels?: readonly ResizablePanelData[];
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
/**
 * A panel or separator as the registry sees it. `value` is the part's own
 * token, so every part is told its index by position in the document.
 */
interface ResizableEntry {
  readonly value: string;
  readonly kind: "panel" | "handle";
  readonly id?: string;
  readonly size?: number;
  readonly min?: number;
  readonly max?: number;
}

const NO_ENTRIES: readonly ResizableEntry[] = [];

const ResizableCompoundContext = createContext<{
  readonly handle: ResizableHandle;
  readonly register: RegisterEntry<ResizableEntry>;
  /** Each registered part's index among the panels or among the separators. */
  readonly indexOf: ReadonlyMap<string, number>;
  readonly sizes: readonly number[];
  readonly panels: readonly ResizablePanelData[];
} | null>(null);

function panelEntry(token: string, props: Readonly<Record<string, unknown>>): ResizableEntry {
  const size = toNumericSize(props["defaultSize"]);
  const min = toNumericSize(props["minSize"]);
  const max = toNumericSize(props["maxSize"]);
  return {
    value: token,
    kind: "panel",
    ...(typeof props["id"] === "string" ? { id: props["id"] } : {}),
    ...(size !== undefined ? { size } : {}),
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
  };
}

/** Panel data from panel entries in order: a panel with no size shares what the sized ones leave. */
function panelData(entries: readonly ResizableEntry[]): ResizablePanelData[] {
  const explicitSum = entries.reduce((sum, entry) => sum + (entry.size ?? 0), 0);
  const unspecifiedCount = entries.filter((entry) => entry.size === undefined).length;
  const fallbackSize = unspecifiedCount > 0 ? Math.max(10, (100 - explicitSum) / unspecifiedCount) : 50;
  return entries.map((entry, i) => ({
    id: entry.id ?? `panel-${i}`,
    defaultSize: entry.size ?? fallbackSize,
    ...(entry.min !== undefined ? { min: entry.min } : {}),
    ...(entry.max !== undefined ? { max: entry.max } : {}),
  }));
}

function samePanels(a: readonly ResizablePanelData[], b: readonly ResizablePanelData[]): boolean {
  return (
    a.length === b.length &&
    a.every((panel, i) => {
      const other = b[i];
      return (
        other !== undefined &&
        panel.id === other.id &&
        panel.defaultSize === other.defaultSize &&
        panel.min === other.min &&
        panel.max === other.max
      );
    })
  );
}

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

type PanelProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly defaultSize?: number | string | undefined;
  readonly minSize?: number | string | undefined;
  readonly maxSize?: number | string | undefined;
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly size: number; readonly collapsed: boolean }) => ReactNode);
};

type HandleProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | ReactElement | undefined;
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly dragging: boolean; readonly focused: boolean }) => ReactNode);
};

/**
 * A composed panel: its index is its position among the registered panels,
 * or, before registrations land, its position among the root's direct children.
 */
function ComposedPanel(props: PanelProps & { readonly walkIndex?: number | undefined }): ReactNode {
  const ctx = useContext(ResizableCompoundContext);
  const token = useId();
  const partRef = useCollectionItem(ctx?.register, panelEntry(token, props));
  const { defaultSize: _ds, minSize: _mn, maxSize: _mx, id: _id, children, walkIndex, ref, ...rest } = props;
  if (ctx === null) return null;
  const index = ctx.indexOf.get(token) ?? walkIndex;
  // A panel inside a host component has no index until its registration lands.
  if (index === undefined) return createElement("div", { ref: partRef, hidden: true });
  const size = ctx.sizes[index] ?? ctx.panels[index]?.defaultSize ?? 50;
  const body = typeof children === "function" ? children({ size, collapsed: size <= 1 }) : children;
  return createElement(ResizablePanelAt, {
    handle: ctx.handle,
    index,
    content: body,
    hostProps: { ...rest, ref: ref === undefined ? partRef : mergeRefs(partRef, ref) },
  });
}

/** A composed separator: indexed like a composed panel, among the separators. */
function ComposedHandle(props: HandleProps & { readonly walkIndex?: number | undefined }): ReactNode {
  const ctx = useContext(ResizableCompoundContext);
  const token = useId();
  const partRef = useCollectionItem(ctx?.register, { value: token, kind: "handle" });
  const { render: _render, children, walkIndex, ref, ...rest } = props;
  if (ctx === null) return null;
  const index = ctx.indexOf.get(token) ?? walkIndex;
  if (index === undefined) return createElement("div", { ref: partRef, hidden: true });
  const content = typeof children === "function" ? children({ dragging: false, focused: false }) : children;
  return createElement(ResizableHandleAt, {
    handle: ctx.handle,
    index,
    hostProps: {
      ...rest,
      ref: ref === undefined ? partRef : mergeRefs(partRef, ref),
      ...(content !== undefined ? { children: content } : {}),
    },
  });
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
    direction = "horizontal",
    panels: panelsProp,
    disabled = false,
    label = "",
    onResize,
    onLayoutChange: _onLayoutChange,
    onLayoutCommit: _onLayoutCommit,
    children,
    render,
    ref,
    controller,
    className,
    style,
    ...element
  } = props;

  // Without `panels` the children are the parts. The panel list the instance
  // needs at its first render is read off the direct `ResizablePanel` children.
  const isCompound = panelsProp === undefined && children !== undefined && !isDescriptionList(children);
  const walkedPanels = useMemo<readonly ResizablePanelData[]>(() => {
    if (panelsProp !== undefined) return panelsProp;
    if (!isCompound) return EMPTY_PANELS;
    const panelChildren = Children.toArray(children as ReactNode).filter(
      (child): child is ReactElement<Record<string, unknown>> =>
        isValidElement(child) && child.type === ResizablePanel,
    );
    return panelData(panelChildren.map((child) => panelEntry("", child.props)));
  }, [panelsProp, isCompound, children]);
  // The direct children are the first render's panels (the server's too); every
  // part also registers, so parts inside host components count once mounted.
  const registry = useCollection(NO_ENTRIES);
  const registered = registry.items;
  const panels = useMemo(() => {
    if (panelsProp !== undefined || registered.length === 0) return walkedPanels;
    const derived = panelData(registered.filter((entry) => entry.kind === "panel"));
    return samePanels(derived, walkedPanels) ? walkedPanels : derived;
  }, [panelsProp, registered, walkedPanels]);
  const indexOf = useMemo(() => {
    const map = new Map<string, number>();
    let panel = 0;
    let separator = 0;
    for (const entry of registered) {
      map.set(entry.value, entry.kind === "panel" ? panel++ : separator++);
    }
    return map;
  }, [registered]);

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

  const kernelApi = handle.api as unknown as {
    sizes(): readonly number[];
    adjust(index: number, move: number): void;
  };
  const rawApi = useMemo(
    () => ({
      sizes: () => kernelApi.sizes(),
      // The kernel moves one separator at a time; walking them left to right
      // settles each panel in turn, within the panels' limits.
      resize: (target: readonly number[]) => {
        for (let index = 0; index < target.length - 1; index += 1) {
          const want = target[index];
          const have = kernelApi.sizes()[index];
          if (want === undefined || have === undefined || want === have) continue;
          kernelApi.adjust(index, want - have);
        }
      },
    }),
    [kernelApi],
  );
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
    const nodes = Children.toArray(children as ReactNode).map((child) => {
      if (!isValidElement(child)) return child;
      if (child.type === ResizablePanel) {
        return createElement(ComposedPanel, { ...(child.props as object), key: child.key, walkIndex: pIdx++ });
      }
      if (child.type === ResizableHandle) {
        return createElement(ComposedHandle, { ...(child.props as object), key: child.key, walkIndex: hIdx++ });
      }
      return child;
    });
    return createElement(
      ResizableCompoundContext.Provider,
      {
        value: {
          handle: handle as unknown as ResizableHandle,
          register: registry.register,
          indexOf,
          sizes: currentSizes,
          panels,
        },
      },
      usePart(handle, "root", { ...element, className, style, ref, children: nodes }, render as never),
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

export function ResizablePanel(props: PanelProps): ReactNode {
  const ctx = useContext(ResizableCompoundContext);
  if (ctx !== null) return createElement(ComposedPanel, props);
  const { defaultSize: _d, minSize: _mn, maxSize: _mx, children, ...rest } = props;
  return ResizableParts.ResizablePanelPart({
    ...rest,
    children: typeof children === "function" ? children({ size: 50, collapsed: false }) : children,
  } as never);
}

export function ResizableHandle(props: HandleProps): ReactNode {
  const ctx = useContext(ResizableCompoundContext);
  if (ctx !== null) return createElement(ComposedHandle, props);
  const { render, children, ...rest } = props;
  const content =
    typeof children === "function" ? children({ dragging: false, focused: false }) : children;
  return renderElement(
    "div",
    { "data-part": "handle", ...rest, ...(content !== undefined ? { children: content } : {}) } as never,
    render as never,
  );
}
