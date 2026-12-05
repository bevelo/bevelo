/**
 * @stable
 */
import {
  Children,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useId,
  useMemo,
  useReducer,
  useRef,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import type {
  PrimitiveResizableApi,
  PrimitiveResizableOptions,
  ResizableLayoutChangeDetails,
  ResizableLayoutCommitDetails,
} from "@bevelo/core/primitives/resizable";
import { isDescriptionList } from "@bevelo/core";
import type {
  Child,
  Description,
  PrimitiveOptions,
  ResizablePanel as ResizablePanelData,
  ResizableSize,
  ResizableStorage,
} from "@bevelo/core";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import {
  mergeRefs,
  renderElement,
  useIsomorphicLayoutEffect,
  type PartElementProps,
  type PrimitiveState,
  type RenderProp,
} from "./primitive";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { RegisterEntry } from "./compound-registry";
import * as ResizableParts from "./resizable-parts";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

export { resizableStorageKey } from "@bevelo/core";

export interface ResizableController {
  sizes(): readonly number[];
  getLayout(): readonly number[];
  setLayout(layout: readonly number[]): boolean;
  resize(sizesOrPanelId: readonly number[] | string, size?: ResizableSize): void;
  collapse(panelId: string): void;
  expand(panelId: string): void;
  isCollapsed(panelId: string): boolean;
}

/** Creates an imperative controller for a `Resizable` group. */
export function createResizableController(): Controller<ResizableController> {
  return createController<ResizableController>();
}

/** The state a panel's render function and class-name function receive. */
export interface ResizablePanelState {
  /** The panel's size in percent. Reading it renders the panel on every frame of a drag. */
  readonly size: number;
  /** Whether the panel is down at its collapsed size, below its minimum. */
  readonly collapsed: boolean;
  /** Whether the panel can collapse. */
  readonly collapsible: boolean;
}

/** The state a handle's render function and class-name function receive. */
export interface ResizableHandleState {
  readonly dragging: boolean;
  readonly disabled: boolean;
  readonly hovering: boolean;
}

/**
 * The resizable wrapper is headless: the primitive owns the percentages, the
 * panels' bounds, the separator ARIA range and the pointer and keyboard
 * gestures; this file only places the panels and separators the host described.
 *
 * `ref` receives the group element; `className`/`style`/`id` and
 * `data-*`/`aria-*` land on the group; `render` replaces the group element.
 */
export type ResizableProps = {
  /** Axis the panels are laid out along. */
  direction?: "horizontal" | "vertical" | undefined;
  /** The panels, in render order. At least two makes separators meaningful. */
  panels?: readonly ResizablePanelData[];
  /** Each panel's size in percent, in panel order. Pass it to control the group. */
  layout?: readonly number[] | undefined;
  /** The layout at first, when the group is not controlled. */
  defaultLayout?: readonly number[] | undefined;
  controller?: Controller<ResizableController>;
  /** Refuses drags and key moves; the separators leave the tab path. */
  disabled?: boolean | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** How far an arrow key moves a handle, in percent. Defaults to 1. */
  step?: number | undefined;
  /** How far Shift with an arrow key moves a handle, in percent. Defaults to 10. */
  largeStep?: number | undefined;
  /** Saves the layout under this key once a gesture completes, and restores it. */
  autoSaveId?: string | undefined;
  /** Where `autoSaveId` saves. Defaults to the browser's local storage. */
  storage?: ResizableStorage | undefined;
  /** Reports the sizes, in percent, whenever the layout changes. */
  onResize?: (sizes: number[]) => void;
  /** Reports every change, including each frame of a drag. `details.cancel()` keeps the layout. */
  onLayoutChange?: (layout: number[], details: ResizableLayoutChangeDetails) => void;
  /** Reports once a gesture that changed the layout ends. */
  onLayoutCommit?: (layout: number[], details: ResizableLayoutCommitDetails) => void;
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
const NO_FLAGS: readonly boolean[] = [];

/**
 * A panel or separator as the registry sees it. `value` is the part's own
 * token, so every part is told its index by position in the document.
 */
interface ResizableEntry {
  readonly value: string;
  readonly kind: "panel" | "handle";
  readonly id?: string;
  readonly size?: ResizableSize;
  readonly min?: ResizableSize;
  readonly max?: ResizableSize;
  readonly collapsible?: boolean;
  readonly collapsedSize?: ResizableSize;
  readonly disabled?: boolean;
}

const NO_ENTRIES: readonly ResizableEntry[] = [];

const ResizableCompoundContext = createContext<{
  readonly handle: ResizableHandle;
  readonly register: RegisterEntry<ResizableEntry>;
  /** Each registered part's index among the panels or among the separators. */
  readonly indexOf: ReadonlyMap<string, number>;
  readonly panels: readonly ResizablePanelData[];
} | null>(null);

/** The resizable api, which the parts and the controller call. */
function apiOf(handle: ResizableHandle): PrimitiveResizableApi {
  return handle.api as PrimitiveResizableApi;
}

function sizeProp(value: unknown): ResizableSize | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function panelEntry(token: string, props: Readonly<Record<string, unknown>>): ResizableEntry {
  const size = sizeProp(props["defaultSize"]);
  const min = sizeProp(props["minSize"]);
  const max = sizeProp(props["maxSize"]);
  const collapsedSize = sizeProp(props["collapsedSize"]);
  return {
    value: token,
    kind: "panel",
    ...(typeof props["id"] === "string" ? { id: props["id"] } : {}),
    ...(size === undefined ? {} : { size }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(collapsedSize === undefined ? {} : { collapsedSize }),
    ...(props["collapsible"] === true ? { collapsible: true } : {}),
  };
}

function handleEntry(token: string, props: Readonly<Record<string, unknown>>): ResizableEntry {
  return {
    value: token,
    kind: "handle",
    ...(props["disabled"] === true ? { disabled: true } : {}),
  };
}

/** Panel data from panel entries in order; a panel with no size shares what the sized ones leave. */
function panelData(entries: readonly ResizableEntry[], seed: string): ResizablePanelData[] {
  return entries.map((entry, index) => ({
    id: entry.id ?? `${seed}-panel-${String(index)}`,
    ...(entry.size === undefined ? {} : { defaultSize: entry.size }),
    ...(entry.min === undefined ? {} : { min: entry.min }),
    ...(entry.max === undefined ? {} : { max: entry.max }),
    ...(entry.collapsible === true ? { collapsible: true } : {}),
    ...(entry.collapsedSize === undefined ? {} : { collapsedSize: entry.collapsedSize }),
  }));
}

/** A panel list as one string, so a list with the same contents keeps its identity. */
function panelsSignature(panels: readonly ResizablePanelData[]): string {
  return panels
    .map((panel) =>
      [
        panel.id,
        panel.defaultSize ?? "",
        panel.min ?? "",
        panel.max ?? "",
        panel.collapsible === true ? "c" : "",
        panel.collapsedSize ?? "",
      ].join(":"),
    )
    .join("|");
}

/**
 * The same array until its contents change. Options are resent on every
 * render, and a fresh identity each time would read as a change forever.
 */
function useStable<Value>(value: Value, signature: string): Value {
  const held = useRef<{ signature: string; value: Value } | null>(null);
  if (held.current === null || held.current.signature !== signature) {
    held.current = { signature, value };
  }
  return held.current.value;
}

/** The host's children as one node per panel, description trees converted. */
function panelContent(children: ReactNode | readonly Child[] | undefined): ReactNode[] {
  if (children === undefined) return [];
  if (isDescriptionList(children)) {
    return (children as readonly Child[]).map((child, index) =>
      descriptionNode(child as Description, index),
    );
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
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}): ReactNode {
  return usePart(props.handle, "handle", props.hostProps ?? {}, props.render as never, {
    index: props.index,
  });
}

type PanelProps = Omit<ComponentPropsWithoutRef<"div">, "children" | "className"> & {
  readonly defaultSize?: ResizableSize | undefined;
  readonly minSize?: ResizableSize | undefined;
  readonly maxSize?: ResizableSize | undefined;
  /** Lets the panel collapse below its minimum, to `collapsedSize`. */
  readonly collapsible?: boolean | undefined;
  /** The size a collapsible panel collapses to. Defaults to 0. */
  readonly collapsedSize?: ResizableSize | undefined;
  readonly className?: string | ((state: ResizablePanelState) => string) | undefined;
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly children?: ReactNode | ((state: ResizablePanelState) => ReactNode);
};

type HandleProps = Omit<ComponentPropsWithoutRef<"div">, "children" | "className"> & {
  readonly render?:
    | RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>
    | ReactElement
    | undefined;
  /** Stops this handle: no drags and no keys, and it leaves the tab order. */
  readonly disabled?: boolean | undefined;
  readonly className?: string | ((state: ResizableHandleState) => string) | undefined;
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly children?: ReactNode | ((state: ResizableHandleState) => ReactNode);
};

/**
 * A composed panel: its index is its position among the registered panels, or,
 * before the registrations land, its position among the root's direct children.
 *
 * A panel whose content reads its size follows the drag frame by frame; one
 * that does not is left alone, which is what keeps a drag off the render path.
 */
function ComposedPanel(props: PanelProps & { readonly walkIndex?: number | undefined }): ReactNode {
  const ctx = useContext(ResizableCompoundContext);
  const token = useId();
  const partRef = useCollectionItem(ctx?.register, panelEntry(token, props));
  const readsSize = useRef(false);
  const readsCollapsed = useRef(false);
  const collapsedNow = useRef<() => boolean>(() => false);
  const collapsedShown = useRef(false);
  const [, follow] = useReducer((tick: number) => tick + 1, 0);
  const instance = ctx?.handle.instance;
  useIsomorphicLayoutEffect(() => {
    if (instance === undefined) return;
    return instance.subscribeLive(() => {
      // A body that shows the size follows every frame; one that only shows
      // whether the panel is collapsed waits for that to turn over.
      if (readsSize.current) {
        follow();
        return;
      }
      if (readsCollapsed.current && collapsedNow.current() !== collapsedShown.current) follow();
    });
  }, [instance]);
  const {
    defaultSize: _size,
    minSize: _min,
    maxSize: _max,
    collapsible: _collapsible,
    collapsedSize: _collapsed,
    children,
    walkIndex,
    ref,
    ...rest
  } = props;
  if (ctx === null) return null;
  const index = ctx.indexOf.get(token) ?? walkIndex;
  // A panel inside a host component has no index until its registration lands.
  if (index === undefined) return createElement("div", { ref: partRef, hidden: true });
  const api = apiOf(ctx.handle);
  const size = api.getLayout()[index] ?? 0;
  const collapsed = api.isCollapsed(index);
  collapsedNow.current = () => api.isCollapsed(index);
  collapsedShown.current = collapsed;
  const state: ResizablePanelState = {
    get size() {
      readsSize.current = true;
      return size;
    },
    get collapsed() {
      readsCollapsed.current = true;
      return collapsed;
    },
    collapsible: ctx.panels[index]?.collapsible === true,
  };
  const body = typeof children === "function" ? children(state) : children;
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
  const partRef = useCollectionItem(ctx?.register, handleEntry(token, props));
  const { render, disabled: _disabled, children, walkIndex, ref, ...rest } = props;
  if (ctx === null) return null;
  const index = ctx.indexOf.get(token) ?? walkIndex;
  if (index === undefined) return createElement("div", { ref: partRef, hidden: true });
  const content =
    typeof children === "function"
      ? children({ dragging: false, disabled: props.disabled === true, hovering: false })
      : children;
  return createElement(ResizableHandleAt, {
    handle: ctx.handle,
    index,
    ...(render === undefined ? {} : { render: render as never }),
    hostProps: {
      ...rest,
      ref: ref === undefined ? partRef : mergeRefs(partRef, ref),
      ...(content === undefined ? {} : { children: content }),
    },
  });
}

/** Where a group with an `autoSaveId` saves, when the host named none. */
function browserStorage(): ResizableStorage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    // Storage is blocked, as it is in a sandboxed frame; saving is a
    // convenience, so the group keeps its layout for this visit only.
    return undefined;
  }
}

export function Resizable(props: ResizableProps): ReactNode {
  const {
    direction = "horizontal",
    panels: panelsProp,
    layout,
    defaultLayout,
    disabled = false,
    label = "",
    step,
    largeStep,
    autoSaveId,
    storage,
    onResize,
    onLayoutChange,
    onLayoutCommit,
    children,
    render,
    ref,
    controller,
    className,
    style,
    ...element
  } = props;
  const seed = useId();

  // Without `panels` the children are the parts. The panel list the instance
  // needs at its first render is read off the direct children.
  const isCompound = panelsProp === undefined && children !== undefined && !isDescriptionList(children);
  const walked = useMemo<{
    readonly panels: readonly ResizablePanelData[];
    readonly locked: readonly boolean[];
  }>(() => {
    if (panelsProp !== undefined) return { panels: panelsProp, locked: NO_FLAGS };
    if (!isCompound) return { panels: EMPTY_PANELS, locked: NO_FLAGS };
    const parts = Children.toArray(children as ReactNode).filter(
      (child): child is ReactElement<Record<string, unknown>> => isValidElement(child),
    );
    return {
      panels: panelData(
        parts
          .filter((child) => child.type === ResizablePanel)
          .map((child) => panelEntry("", child.props)),
        seed,
      ),
      locked: parts
        .filter((child) => child.type === ResizableHandle)
        .map((child) => child.props["disabled"] === true),
    };
  }, [panelsProp, isCompound, children, seed]);
  // The direct children are the first render's parts (the server's too); every
  // part also registers, so parts inside host components count once mounted.
  const registry = useCollection(NO_ENTRIES);
  const registered = registry.items;
  const derived = useMemo(() => {
    if (panelsProp !== undefined || registered.length === 0) return walked;
    return {
      panels: panelData(
        registered.filter((entry) => entry.kind === "panel"),
        seed,
      ),
      locked: registered
        .filter((entry) => entry.kind === "handle")
        .map((entry) => entry.disabled === true),
    };
  }, [panelsProp, registered, walked, seed]);
  const panels = useStable(derived.panels, panelsSignature(derived.panels));
  const locked = useStable(derived.locked, derived.locked.map(String).join(","));
  const indexOf = useMemo(() => {
    const map = new Map<string, number>();
    let panel = 0;
    let separator = 0;
    for (const entry of registered) {
      map.set(entry.value, entry.kind === "panel" ? panel++ : separator++);
    }
    return map;
  }, [registered]);

  const handle = usePrimitive(resizablePrimitive, {
    direction,
    panels,
    locked,
    disabled,
    label,
    ...(layout === undefined ? {} : { layout }),
    ...(defaultLayout === undefined ? {} : { defaultLayout }),
    ...(step === undefined ? {} : { step }),
    ...(largeStep === undefined ? {} : { largeStep }),
    ...(autoSaveId === undefined
      ? {}
      : { autoSaveId, storage: storage ?? browserStorage() }),
    ...(onResize === undefined ? {} : { onResize }),
    ...(onLayoutChange === undefined ? {} : { onLayoutChange }),
    ...(onLayoutCommit === undefined ? {} : { onLayoutCommit }),
  } as Partial<PrimitiveResizableOptions>);

  const api = handle.api as PrimitiveResizableApi;
  const controllerApi = useMemo<ResizableController>(
    () => ({
      sizes: () => api.getLayout(),
      getLayout: () => api.getLayout(),
      setLayout: (next) => api.setLayout(next),
      resize: (sizesOrId, size) => {
        if (Array.isArray(sizesOrId)) {
          api.setLayout(sizesOrId as readonly number[]);
          return;
        }
        if (typeof sizesOrId === "string" && size !== undefined) api.resize(sizesOrId, size);
      },
      collapse: (panelId) => {
        api.collapse(panelId);
      },
      expand: (panelId) => {
        api.expand(panelId);
      },
      isCollapsed: (panelId) => api.isCollapsed(panelId),
    }),
    [api],
  );
  useControllerAttach(controller, controllerApi);

  if (isCompound) {
    let panelIndex = 0;
    let handleIndex = 0;
    const nodes = Children.toArray(children as ReactNode).map((child) => {
      if (!isValidElement(child)) return child;
      if (child.type === ResizablePanel) {
        return createElement(ComposedPanel, {
          ...(child.props as object),
          key: child.key,
          walkIndex: panelIndex++,
        });
      }
      if (child.type === ResizableHandle) {
        return createElement(ComposedHandle, {
          ...(child.props as object),
          key: child.key,
          walkIndex: handleIndex++,
        });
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
  const {
    defaultSize: _size,
    minSize: _min,
    maxSize: _max,
    collapsible: _collapsible,
    collapsedSize: _collapsedSize,
    className,
    children,
    ...rest
  } = props;
  const state: ResizablePanelState = { size: 100, collapsed: false, collapsible: false };
  return ResizableParts.ResizablePanelPart({
    ...rest,
    ...(className === undefined
      ? {}
      : { className: typeof className === "function" ? className(state) : className }),
    children: typeof children === "function" ? children(state) : children,
  } as never);
}

export function ResizableHandle(props: HandleProps): ReactNode {
  const ctx = useContext(ResizableCompoundContext);
  if (ctx !== null) return createElement(ComposedHandle, props);
  const { render, disabled, className, children, ...rest } = props;
  const state: ResizableHandleState = {
    dragging: false,
    disabled: disabled === true,
    hovering: false,
  };
  const content = typeof children === "function" ? children(state) : children;
  return renderElement(
    "div",
    {
      "data-part": "handle",
      ...rest,
      ...(className === undefined
        ? {}
        : { className: typeof className === "function" ? className(state) : className }),
      ...(content === undefined ? {} : { children: content }),
    } as never,
    render as never,
  );
}
