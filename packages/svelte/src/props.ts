// The Svelte adapter's hand-written prop types. The per-component props are
// declared inline on each .svelte component (the primitive's options are the
// truth); only the icon, which is not primitive-backed, types its props here.
//
// @stable — follows semver.

/** Props for `Icon`. */
export interface IconProps {
  name: string;
  size?: number | undefined;
  strokeWidth?: number | undefined;
  label?: string | undefined;
  class?: string | undefined;
}
