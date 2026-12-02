// The Vue adapter for `Loader` on the headless path: `loaderPrimitive` owns
// the three-state visibility machine and timer binding; Vue renders the root,
// polite status region, spinner, and label.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent } from "vue";
import { loaderPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(loaderPrimitive);

export const Loader = defineComponent({
  name: "Loader",
  inheritAttrs: false,
  props: {
    ...schema.props,
    loading: { type: Boolean, required: false, default: false },
    label: { type: String, required: false },
    delay: { type: Number, required: false },
    minDuration: { type: Number, required: false },
    now: { type: Function, required: false },
    size: { type: String, required: false },
    schedule: { type: Function, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(loaderPrimitive, schema.bind(props, () => {
      const options: Record<string, unknown> = { loading: props.loading === true };
      if (props.label !== undefined) options["label"] = props.label;
      if (props.delay !== undefined) options["delay"] = props.delay;
      if (props.minDuration !== undefined) options["minDuration"] = props.minDuration;
      if (props.now !== undefined) options["now"] = props.now;
      if (props.size !== undefined) options["size"] = props.size;
      if (props.schedule !== undefined) options["schedule"] = props.schedule;
      return options;
    }));

    const defaults = loaderPrimitive.defaults;

    return () => {
      void handle.revision.value;
      const text = props.label ?? (defaults.label as string | undefined) ?? "";
      const spinner = renderPart(handle, "spinner", { key: "spinner" });
      const words = renderPart(handle, "label", { key: "label" }, text);
      const status = renderPart(handle, "status", { key: "status" }, [spinner, words]);
      return renderPart(handle, "root", { ...attrs }, status);
    };
  },
});

/** Props for `Loader`. */
export type LoaderProps = InstanceType<typeof Loader>["$props"];
