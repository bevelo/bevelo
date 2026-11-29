// The avatar primitive: an image lifecycle plus the two parts a host paints.
//
// The component is one small piece of state — the image's lifecycle — and
// everything else is derived: which of the two parts is on screen follows the
// lifecycle, the initials follow the name, and the label follows alt/name. The
// image's own load and error events move the lifecycle, which is why they are
// part listeners here instead of a ref: the adapter attaches them to whatever
// element it renders for the `image` part, so a composed avatar (the host
// places AvatarImage itself) keeps the same behaviour as the whole one.
//
// What the kernel cannot do is render the fallback's text: SlotDefinition has
// no children (plan W1-14), so a wrapper supplies `initials(name)` as the
// part's content. The api exposes the same string so both surfaces agree.
//
// `parts` selects the composed shape: both parts render, each carrying its own
// `hidden` flag, because the host placed both and neither may vanish. The
// whole shape renders only the one that is on screen.
//
// The data model (`initials`, `AvatarStatus`, `AvatarSize`) lives in the
// view-based component until that component is retired; importing it keeps one
// definition of the initials rule and one union of statuses.

//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.
import { initials } from "../foundation/text";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { AvatarSize, AvatarStatus } from "./avatar-logic";

export type PrimitiveAvatarOptions = {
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
  /** Composed mode: render both parts and mark the hidden one. */
  parts?: boolean;
  /** Called when the image lifecycle changes, never for the initial state. */
  onStatusChange?: (status: AvatarStatus) => void;
};

export type PrimitiveAvatarState = {
  status: AvatarStatus;
  src: string;
  /**
   * The last host-declared status this instance folded. It is the fold's
   * memory: a `status` prop applies once, when it changes, so it is a
   * correction rather than a value re-applied on every update.
   */
  declared: AvatarStatus | undefined;
};

export type PrimitiveAvatarApi = {
  /** The lifecycle right now. */
  readonly status: AvatarStatus;
  /** The initials the fallback shows, derived from the name. */
  readonly initials: string;
  /** The image reported that it loaded; ignored once the state is error. */
  markLoaded(): void;
  /** The image reported that it failed; error is terminal. */
  markError(): void;
};

const NO_SRC = "";

/**
 * The lifecycle a fresh instance starts in.
 *
 * No source is the fallback's own case, so it starts in error rather than
 * loading: there is no third state in which neither the image nor the initials
 * would be shown.
 */
function startStatus(status: AvatarStatus | undefined, src: string): AvatarStatus {
  return status ?? (src === NO_SRC ? "error" : "loading");
}

export const avatarPrimitive = definePrimitive<
  PrimitiveAvatarOptions,
  PrimitiveAvatarState,
  PrimitiveAvatarApi
>({
  name: "avatar",
  defaults: { src: "", alt: "", name: "", size: "md", loading: true, parts: false },
  options: {
    src: "string",
    alt: "string",
    name: "string",
    size: "string",
    status: "string",
    loading: "boolean",
    parts: "boolean",
    onStatusChange: "callback",
  },
  state: (options) => ({
    status: startStatus(options.status, options.src ?? NO_SRC),
    src: options.src ?? NO_SRC,
    declared: options.status,
  }),
  sync: (options, state) => {
    const src = options.src ?? NO_SRC;
    const declared = options.status;
    // A different source is a new attempt; a host-declared status is a
    // correction of the current one. Both arrive as options, so both are folded
    // here; the src reset wins when the two change together, as it does in the
    // view-based component.
    if (declared !== state.declared) {
      return {
        declared,
        src,
        status: startStatus(declared, src),
      };
    }
    if (src !== state.src) {
      return { src, status: startStatus(undefined, src) };
    }
    return undefined;
  },
  api: ({ get, set, options, emit }) => {
    const move = (next: AvatarStatus): void => {
      if (get().status === next) {
        return;
      }
      set({ status: next });
      emit("onStatusChange", next);
    };
    return {
      get status() {
        return get().status;
      },
      get initials() {
        return initials(options().name ?? "");
      },
      markLoaded() {
        // A source that errored is finished: a late load from the previous
        // source is a race, not permission to go back online.
        if (get().status === "error") {
          return;
        }
        move("loaded");
      },
      markError() {
        move("error");
      },
    };
  },
  slots: (state, options) => {
    const alt = options.alt ?? "";
    const name = options.name ?? "";
    const size = options.size ?? "md";
    const composed = options.parts === true;
    const namedLabel = alt === "" && name !== "";
    const label = alt !== "" ? alt : name;
    const showImage = state.src !== NO_SRC && state.status !== "error";
    const showInitials = !showImage;
    // One label, announced once: the name labels the root only when no image
    // alt already does.
    const labelledRoot = label !== "" && (!showImage || namedLabel);

    return {
      root: {
        tag: "div",
        state: () => ({
          status: state.status,
          src: state.src,
          size,
          label,
          initials: initials(name),
          showImage,
          showInitials,
        }),
        attrs: () => ({
          "data-part": "avatar",
          "data-slot": "avatar",
          "data-state": state.status,
          "data-size": size,
          role: labelledRoot ? "img" : undefined,
          "aria-label": labelledRoot ? label : undefined,
        }),
      },
      image: {
        tag: "img",
        // Composed mode keeps both parts in the tree even before the host has
        // told the root a source: the host commissioned the part, so it must not
        // disappear. Its own props carry the src in that mode.
        when: (_current, current) => {
          const currentSrc = current.src ?? NO_SRC;
          const onScreen = currentSrc !== NO_SRC && state.status !== "error";
          return onScreen || current.parts === true;
        },
        state: () => ({ status: state.status, src: state.src }),
        attrs: () => {
          const attrs: Record<string, AttrValue> = {
            src: state.src,
            // alt="" plus aria-hidden when the name is the label: the picture is
            // decorative then, and announcing "image" after the name would repeat
            // the person without adding information.
            alt,
            "aria-hidden": alt === "" ? "true" : undefined,
            loading: options.loading === false ? "eager" : "lazy",
            decoding: "async",
            draggable: "false",
            hidden: composed && !showImage ? true : undefined,
            "data-part": "image",
            "data-slot": "avatar-image",
          };
          return attrs;
        },
        on: (_current, _currentOptions, ctx) => ({
          load: () => ctx.api.markLoaded(),
          error: () => ctx.api.markError(),
        }),
      },
      initials: {
        tag: "span",
        when: () => showInitials || composed,
        state: () => ({
          status: state.status,
          initials: initials(name),
        }),
        attrs: () => ({
          "data-part": "initials",
          "data-slot": "avatar-fallback",
          hidden: composed && showImage ? true : undefined,
          // The initials repeat the label the root (or the image) already
          // carries, so they are never announced twice.
          "aria-hidden": "true",
        }),
      },
    };
  },
});
