/**
 * @stable
 */
import { createContext, createElement, Fragment, useContext, useEffect, useState } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { avatarPrimitive } from "@bevelo/core";
import type {
  AvatarSize,
  AvatarStatus,
  AvatarStatusChangeReason,
  ChangeDetails,
  PrimitiveAvatarApi,
  PrimitiveOptions,
} from "@bevelo/core";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

/** The props `Avatar` takes: the image lifecycle and the host's own channels. */
export interface AvatarProps {
  /** Image URL; an empty string means "there is no picture". */
  src?: string | undefined;
  /** The image's text alternative. Empty makes the image decorative. */
  alt?: string | undefined;
  /** The person's name; its initials are the fallback and its text the label. */
  name?: string | undefined;
  size?: AvatarSize | undefined;
  /** The host's starting lifecycle state; the image events own it after that. */
  status?: AvatarStatus | undefined;
  /** Whether the image is fetched lazily (the default) or eagerly. */
  loading?: boolean | undefined;
  /** Called when the image lifecycle changes, never for the initial state. */
  onStatusChange?:
    | ((status: AvatarStatus, details: ChangeDetails<AvatarStatusChangeReason>) => void)
    | undefined;
  /** Composed mode; the composition root sets it and a host never needs to. */
  parts?: boolean | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replaces the root element in the whole form; the composed form owns it. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The props a composed avatar takes: the whole component's props, plus the two
 * parts the host places.
 *
 * A composed avatar's `src`, `alt` and `name` are read off the parts, so the
 * host writes the person once - `<AvatarImage src={...} alt={...}/>` and
 * `<AvatarFallback>CN</AvatarFallback>` - instead of repeating them as props.
 * Props still win when given, for a host that drives the component from data.
 */
export interface ComposedAvatarProps extends AvatarProps {
  children?: ReactNode | undefined;
}

/** The props one avatar part accepts: the host's channels and element props. */
export type AvatarPartProps = PartHostProps<PrimitiveState>;

/** The props the fallback accepts: a part's, plus how long it waits. */
export interface AvatarFallbackProps extends AvatarPartProps {
  /**
   * How long to wait, in milliseconds, before the fallback shows, so a fast
   * image appears without the initials flashing first. Without one the
   * fallback shows at once.
   */
  delay?: number | undefined;
}

type AvatarHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/**
 * The context the parts read their handle from.
 *
 * A part has to reach the instance the composition root created, and the
 * headless adapter's handle is a value like any other, so it travels through a
 * context of this family's own.
 */
const AvatarContext = /* @__PURE__ */ createContext<AvatarHandle | null>(null);

/** The picture a composed avatar shows, as an image part reports it. */
interface AvatarImageSource {
  readonly src?: string | undefined;
  readonly alt?: string | undefined;
}

/**
 * Where an image part reports its `src` and `alt` once mounted, so the
 * instance loads the picture wherever the host placed the part.
 */
const AvatarImageSourceContext = /* @__PURE__ */ createContext<
  ((source: AvatarImageSource) => () => void) | null
>(null);

/**
 * The image a composed tree names: its source and its text alternative. It
 * settles server markup and the first render; an image part inside a host
 * component reports itself through `AvatarImageSourceContext` once mounted.
 */
function imageFromParts(node: ReactNode): { src?: string; alt?: string } {
  const found: { src?: string; alt?: string } = {};
  const visit = (child: ReactNode): void => {
    if (Array.isArray(child)) {
      for (const entry of child) {
        visit(entry as ReactNode);
      }
      return;
    }
    if (child === null || typeof child !== "object" || !("type" in child)) {
      return;
    }
    if ((child as { type: unknown }).type === AvatarImage) {
      const props = child.props as { src?: unknown; alt?: unknown };
      if (typeof props.src === "string") {
        found.src = props.src;
      }
      if (typeof props.alt === "string") {
        found.alt = props.alt;
      }
      return;
    }
    // Anything else is transparent: a row or a wrapper between the avatar and
    // its image does not hide the source from the component's model.
    visit((child.props as { children?: ReactNode }).children);
  };
  visit(node);
  return found;
}

/**
 * An avatar, composed out of the parts the host places.
 *
 * Without children it is the whole component: the primitive's root with its
 * image and its initials, both rendered by this wrapper because a slot carries
 * attributes and not content. With children it is the composition root: the
 * instance is created, published to the parts below at any depth, and the
 * primitive's own image and fallback are not rendered - the host's elements are
 * the ones on screen, each carrying the part's attributes, state and listeners.
 */
export function Avatar(props: ComposedAvatarProps): ReactElement {
  const { children } = props;
  if (children === undefined || children === null || children === false) {
    return createElement(AvatarWhole, props);
  }
  return createElement(AvatarComposition, props);
}

Avatar.displayName = "Avatar";

/** The whole avatar: the primitive's two parts, with the kit's own content. */
function AvatarWhole(props: ComposedAvatarProps): ReactElement {
  const record = props as unknown as Record<string, unknown>;
  const handle = usePrimitive(avatarPrimitive, {
    src: props.src ?? "",
    alt: props.alt ?? "",
    name: props.name ?? "",
    ...(props.size === undefined ? {} : { size: props.size }),
    ...(props.status === undefined ? {} : { status: props.status }),
    ...(props.loading === undefined ? {} : { loading: props.loading }),
    // The whole form renders the visible part only, unless the host asked for
    // both (the composed shape's markup without the composition root).
    parts: props.parts === true,
    ...(props.onStatusChange === undefined ? {} : { onStatusChange: props.onStatusChange }),
  });
  const capture = props.ref;
  const initials = (handle.api as PrimitiveAvatarApi).initials;
  const image = usePart(handle, "image", {});
  const fallback = usePart(handle, "initials", { children: initials });
  return usePart(
    handle,
    "root",
    {
      ...hostChannelProps(record),
      ref: capture,
      children: createElement(Fragment, null, image, fallback),
    },
    props.render,
  ) as ReactElement;
}

/** The composition root: the host's parts are the root's children. */
function AvatarComposition(props: ComposedAvatarProps): ReactElement {
  const record = props as unknown as Record<string, unknown>;
  const {
    children,
    render: _render,
    ref: _ref,
    src,
    alt,
    name,
    size,
    status,
    loading,
    onStatusChange,
    ...options
  } = props;
  const image = imageFromParts(children);
  const [reported, setReported] = useState<AvatarImageSource>({});
  const [report] = useState(() => (source: AvatarImageSource) => {
    setReported(source);
    return () => setReported({});
  });
  const handle = usePrimitive(avatarPrimitive, {
    ...options,
    ...(name === undefined ? {} : { name }),
    ...(size === undefined ? {} : { size }),
    ...(status === undefined ? {} : { status }),
    ...(loading === undefined ? {} : { loading }),
    ...(onStatusChange === undefined ? {} : { onStatusChange }),
    src: src ?? image.src ?? reported.src ?? "",
    alt: alt ?? image.alt ?? reported.alt ?? "",
    parts: true,
  });  const root = usePart(handle, "root", {
    ...hostChannelProps(record),
    children,
  });
  // The root is a part of its own: the host's parts are its children, and the
  // kit's root element is the box they sit in. The instance's own element - the
  // one the kit would have inserted - is not rendered by the composition root.
  return createElement(
    AvatarImageSourceContext.Provider,
    { value: report },
    createElement(AvatarContext.Provider, { value: handle as AvatarHandle }, root),
  );
}

/** The handle a part reads, or a message that says how to give it one. */
function useAvatarHandle(part: string): AvatarHandle {
  const handle = useContext(AvatarContext);
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Avatar> (the composition root that creates the instance).",
    );
  }
  return handle;
}

/**
 * The picture.
 *
 * The load and error listeners are the primitive's, so they travel with the
 * part whether this wrapper or the whole `Avatar` renders it; the hidden flag
 * that swaps it for the fallback is the primitive's too.
 */
export function AvatarImage(props: AvatarPartProps): ReactNode {
  const { render, ...rest } = props;
  const report = useContext(AvatarImageSourceContext);
  const record = props as Record<string, unknown>;
  const src = typeof record["src"] === "string" ? record["src"] : undefined;
  const alt = typeof record["alt"] === "string" ? record["alt"] : undefined;
  useIsomorphicLayoutEffect(() => report?.({ src, alt }), [report, src, alt]);
  return usePart(
    useAvatarHandle("AvatarImage"),
    "image",
    rest,
    render,
  );
}

/**
 * Whether the fallback's wait is over. A delay starts when the avatar mounts,
 * so an image the browser answers quickly is the first thing drawn.
 */
function useFallbackDelay(delay: number | undefined): boolean {
  const waits = delay !== undefined && delay > 0;
  const [elapsed, setElapsed] = useState(!waits);
  useEffect(() => {
    if (!waits) {
      setElapsed(true);
      return;
    }
    const timer = setTimeout(() => setElapsed(true), delay);
    return () => clearTimeout(timer);
  }, [waits, delay]);
  return elapsed || !waits;
}

/**
 * What is shown while there is no picture: the person's initials by default,
 * or the host's children, such as a two-line fallback.
 */
export function AvatarFallback(props: AvatarFallbackProps): ReactNode {
  const { render, delay, ...rest } = props;
  const handle = useAvatarHandle("AvatarFallback");
  const initials = (handle.api as PrimitiveAvatarApi).initials;
  const waited = useFallbackDelay(delay);
  return usePart(
    handle,
    "initials",
    {
      ...rest,
      ...(waited ? {} : { hidden: true }),
      children: props.children === undefined ? initials : props.children,
    },
    render,
  );
}

// The compatibility names for this entry.
export * from "./compat/avatar";
