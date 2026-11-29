// An avatar: an image plus an initials fallback, driven by the image's own load
// and error events.
//
// The primitive owns the lifecycle and both parts' attributes; this wrapper
// renders the component's own markup, because a slot carries attributes and not
// content: the initials text and the choice between the whole form and the
// composed one are made here.
//
// Two forms, chosen by children. Without children this is the whole component:
// the primitive's image and fallback, with the initials derived from the name.
// With children it is the composition root — `<Avatar><AvatarImage/><AvatarFallback/></Avatar>`
// — and the host's parts are the root's children. React decides the same thing by
// looking for its own part components in the children; Solid cannot inspect
// created children, so the presence of children is the signal.
//
// @stable — follows semver.

import { createContext, createEffect, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { avatarPrimitive } from "@ui-kit/core";
import type { AvatarSize, AvatarStatus, PrimitiveOptions } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { hostProps } from "./headless-props";

const AVATAR_OWNED = [
  "src",
  "alt",
  "name",
  "size",
  "status",
  "loading",
  "parts",
  "onStatusChange",
  "children",
] as const;

/** The props `Avatar` takes. */
export interface AvatarProps {
  /** Image URL; an empty string means "there is no picture". */
  src?: string;
  /** The image's text alternative. Empty makes the image decorative. */
  alt?: string;
  /** The person's name; its initials are the fallback and its text the label. */
  name?: string;
  size?: AvatarSize;
  /** The host's starting lifecycle state; the image events own it after that. */
  status?: AvatarStatus;
  /** Whether the image is fetched lazily (the default) or eagerly. */
  loading?: boolean;
  /** Called when the image lifecycle changes, never for the initial state. */
  onStatusChange?: (status: AvatarStatus) => void;
  class?: string;
  style?: string | JSX.CSSProperties;
  /** With children: the composed form, and the host's parts are the root's. */
  children?: JSX.Element;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** The props one avatar part accepts. */
export type AvatarPartProps = Record<string, unknown> & {
  children?: JSX.Element;
};

type AvatarHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/**
 * The context the parts read their handle from. Solid creates components
 * eagerly, so the root is created inside the provider (below) rather than before
 * it, which is the same arrangement the adapter's own createParts uses.
 */
const AvatarContext = createContext<AvatarHandle | undefined>();

/** The handle a part reads, or a message that says how to give it one. */
function useAvatarHandle(part: string): AvatarHandle {
  const handle = useContext(AvatarContext);
  if (handle === undefined) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Avatar> (the composition root that creates the instance).",
    );
  }
  return handle;
}

interface RootContentProps {
  readonly handle: AvatarHandle;
  readonly host: () => Record<string, unknown>;
  readonly children: () => unknown;
  readonly composed: () => boolean;
}

/**
 * The root part, created under the provider so its children can read context.
 *
 * The mode is decided here, not in `Avatar`: reading `children` creates the
 * host's part components, and Solid creates a component the moment its props are
 * read. Doing it in `Avatar` would create `AvatarImage` before the provider
 * exists, so the part would not find its handle.
 */
function AvatarRoot(props: RootContentProps): JSX.Element {
  props.handle.instance.update({ parts: props.composed() });
  return usePart(
    props.handle,
    "root",
    () => ({ ...props.host(), children: props.children }),
  );
}

/**
 * An avatar: the whole component, or the composition root its parts live in.
 */
export function Avatar(props: AvatarProps): JSX.Element {
  // Never called in this body: see AvatarRoot.
  const composed = (): boolean => props.children !== undefined;
  const handle = usePrimitive(avatarPrimitive, () => ({
    ...(props.src === undefined ? {} : { src: props.src }),
    ...(props.alt === undefined ? {} : { alt: props.alt }),
    ...(props.name === undefined ? {} : { name: props.name }),
    ...(props.size === undefined ? {} : { size: props.size }),
    ...(props.status === undefined ? {} : { status: props.status }),
    ...(props.loading === undefined ? {} : { loading: props.loading }),
    ...(props.onStatusChange === undefined ? {} : { onStatusChange: props.onStatusChange }),
  }));
  const partHandle = handle as unknown as AvatarHandle;
  const image = usePart(partHandle, "image", () => ({}));
  const fallback = usePart(partHandle, "initials", () => ({
    get children() {
      // Reading the part tracks the instance's revision, so the initials follow
      // a name the host changed.
      return (partHandle.part("initials")?.state["initials"] as string | undefined) ?? "";
    },
  }));
  const content = (): unknown => (composed() ? props.children : [image, fallback]);
  return (
    <AvatarContext.Provider value={partHandle}>
      <AvatarRoot
        handle={partHandle}
        host={() =>
          hostProps(props as unknown as Record<string, unknown>, AVATAR_OWNED)
        }
        children={content}
        composed={composed}
      />
    </AvatarContext.Provider>
  );
}

/**
 * The picture.
 *
 * It keeps the image lifecycle: the load and error listeners are the primitive's,
 * so they travel with the element whichever form rendered it. Solid cannot read
 * the parts before it creates the instance (React does), so the image feeds its
 * own `src`/`alt` to the instance here: the root's label and `data-state` follow
 * the part the host wrote.
 */
export function AvatarImage(props: AvatarPartProps): JSX.Element {
  const handle = useAvatarHandle("AvatarImage");
  createEffect(() => {
    const src = props["src"];
    const alt = props["alt"];
    if (src === undefined && alt === undefined) {
      return;
    }
    handle.instance.update({
      ...(typeof src === "string" ? { src } : {}),
      ...(typeof alt === "string" ? { alt } : {}),
    });
  });
  return usePart(
    handle,
    "image",
    () => hostProps(props as unknown as Record<string, unknown>, []),
    props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined,
  );
}

/**
 * What is shown while there is no picture: the person's initials by default, or
 * the host's children - the reference's two-line fallback included.
 */
export function AvatarFallback(props: AvatarPartProps): JSX.Element {
  const handle = useAvatarHandle("AvatarFallback");
  return usePart(
    handle,
    "initials",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, []),
      get children() {
        if (props.children !== undefined) {
          return props.children;
        }
        // Reading the part tracks the revision; the primitive derives the
        // initials from the name it was given.
        return (handle.part("initials")?.state["initials"] as string | undefined) ?? "";
      },
    }),
    props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined,
  );
}
