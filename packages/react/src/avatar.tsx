/**
 * @stable
 */
import { createElement, isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";
import { avatar } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { presentIn, readIn, usePart, usePrimitive } from "./primitive";
import type { PartHostProps, PrimitiveHandle, PrimitiveState } from "./primitive";

const WholeAvatar = createReactComponent(avatar);

/** Props for `Avatar`. */
export type AvatarProps = PropsOfComponent<typeof WholeAvatar>;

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
  children?: ReactNode;
}

/** The name of the context an avatar's parts read their handle from. */
const AVATAR = "avatar";

/**
 * The parts this family owns, compared by identity so another family's part
 * cannot switch this component into composition.
 */
const AVATAR_PARTS: ReadonlySet<unknown> = new Set<unknown>([AvatarImage, AvatarFallback]);

/** Whether a node tree holds one of this family's parts. */
function hasAvatarParts(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasAvatarParts(child as ReactNode));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (AVATAR_PARTS.has(node.type)) {
    return true;
  }
  // A part counts wherever the host put it: a row or a wrapper around the
  // picture is still the host composing this component.
  return hasAvatarParts((node.props as { children?: ReactNode }).children);
}

/** The image a composed tree names: its source and its text alternative. */
function imageFromParts(node: ReactNode): { src?: string; alt?: string } {
  const found: { src?: string; alt?: string } = {};
  const visit = (child: ReactNode): void => {
    if (Array.isArray(child)) {
      for (const entry of child) {
        visit(entry as ReactNode);
      }
      return;
    }
    if (!isValidElement(child)) {
      return;
    }
    if (child.type === AvatarImage) {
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
 * The props one avatar part accepts: the host's channels plus every element
 * prop, written on the element the part renders over the kit's own.
 */
export type AvatarPartProps = PartHostProps<PrimitiveState>;

/**
 * An avatar, composed out of the parts the host places.
 *
 * Without children this is the generated whole component, unchanged. With
 * children it is the composition root: the instance is created, published to
 * the parts below, and its own element is never inserted - the host's elements
 * are the ones on screen.
 */
export function Avatar(props: ComposedAvatarProps): ReactElement {
  if (!hasAvatarParts(props.children)) {
    return createElement(WholeAvatar, props as AvatarProps);
  }
  return createElement(AvatarComposition, props);
}

Avatar.displayName = "Avatar";

function AvatarComposition(props: ComposedAvatarProps): ReactElement {
  const { children, render: _render, src, alt, ...options } = props;
  const image = imageFromParts(children);
  const handle = usePrimitive(avatar, {
    ...options,
    src: src ?? image.src ?? "",
    alt: alt ?? image.alt ?? "",
    parts: true,
  } as never);
  const Provider = presentIn(handle, AVATAR);
  // The root is a part of its own: the host's parts are its children, and the
  // kit's root element is the box they sit in. The instance's own element - the
  // one the kit would have inserted - is not rendered by the composition root.
  return createElement(Provider, null, usePart("root", handle, { children }));
}

/** The handle a part reads, or a message that says how to give it one. */
function useAvatarHandle(part: string): PrimitiveHandle {
  const handle = readIn<PrimitiveHandle>(AVATAR, { optional: true, part });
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
 * It keeps the image lifecycle: the kit renders it hidden until it loads, its
 * load and error events move the state, and the fallback follows. A composed
 * image is the host's node, so those listeners travel as props; the same
 * attributes the whole component writes are on it, which is what makes the two
 * forms behave alike.
 */
export function AvatarImage(props: AvatarPartProps): ReactNode {
  return usePart("image", useAvatarHandle("AvatarImage"), props);
}

/**
 * What is shown while there is no picture: the person's initials by default,
 * or the host's children - the reference's two-line fallback included.
 */
export function AvatarFallback(props: AvatarPartProps): ReactNode {
  return usePart("initials", useAvatarHandle("AvatarFallback"), props);
}
