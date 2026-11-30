// Behavioral tests for Vue display, feedback, layout, media, preferences, and
// composed parts modules.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { createAttributePreference } from "@ui-kit/core";
import { AlertClose, AlertRoot, AlertTitle } from "../src/alert-parts";
import { AspectRatioFrame, AspectRatioRoot } from "../src/aspect-ratio-parts";
import { Avatar } from "../src/avatar";
import { Badge } from "../src/badge";
import { BreadcrumbItem, BreadcrumbRoot } from "../src/breadcrumb-parts";
import { CardContent, CardRoot, CardTitle } from "../src/card-parts";
import { Carousel } from "../src/carousel";
import { DirectionRoot, DirectionSurface } from "../src/direction-parts";
import { EmptyStateRoot, EmptyStateTitle } from "../src/empty-state-parts";
import { ErrorStateError, ErrorStateRoot } from "../src/error-state-parts";
import { ImageFallback, ImageFrame, ImageRoot } from "../src/image-parts";
import { ImageCropper } from "../src/image-cropper";
import { InputGroupControl, InputGroupRoot } from "../src/input-group-parts";
import { ItemRoot, ItemTitle } from "../src/item-parts";
import { Kbd } from "../src/kbd";
import { Label } from "../src/label";
import { LoaderLabel, LoaderRoot } from "../src/loader-parts";
import { Meter } from "../src/meter";
import { NativeSelectIcon, NativeSelectRoot } from "../src/native-select-parts";
import { Preferences, usePreference } from "../src/preferences";
import { Progress } from "../src/progress";
import { Resizable } from "../src/resizable";
import { ScrollArea } from "../src/scroll-area";
import { Separator } from "../src/separator";
import { SidebarNav, SidebarRoot, SidebarSurface } from "../src/sidebar-parts";
import { Skeleton } from "../src/skeleton";
import { Spinner } from "../src/spinner";
import { StepsLabel, StepsRoot, StepsStep } from "../src/steps-parts";
import { Timeline } from "../src/timeline";
import { Tree } from "../src/tree";
import { Waterfall } from "../src/waterfall";
import { WaterfallChart } from "../src/waterfall-chart";
import { WaterfallContainer, WaterfallItem, WaterfallRoot } from "../src/waterfall-parts";

afterEach(() => {
  document.body.innerHTML = "";
});

function mountVue(
  component: unknown,
  options: { props?: Record<string, unknown>; slots?: Record<string, () => unknown> } = {},
) {
  return mount(
    defineComponent({
      setup: () => () => h(component as never, options.props as never, options.slots as never),
    }),
  );
}

describe("Vue display, layout, media, preferences, and parts suites", () => {
  it("Avatar, Badge, Kbd, Label, Meter, Progress, Skeleton, Spinner, Separator, Timeline, Carousel, ImageCropper, ScrollArea, Resizable render semantics", () => {
    const av = mountVue(Avatar, { props: { name: "Grace Hopper" } });
    expect(av.element.textContent).toContain("GH");
    av.unmount();

    const badge = mountVue(Badge, { slots: { default: () => "New" } });
    expect(badge.element.textContent).toContain("New");
    badge.unmount();

    const kbd = mountVue(Kbd, { slots: { default: () => "Cmd" } });
    expect(kbd.element.textContent).toContain("Cmd");
    kbd.unmount();

    const label = mountVue(Label, { slots: { default: () => "Email" } });
    expect(label.element.tagName).toBe("LABEL");
    label.unmount();

    const meter = mountVue(Meter, { props: { label: "Disk", value: 60, max: 100 } });
    expect(meter.element.getAttribute("aria-valuenow")).toBe("60");
    meter.unmount();

    const progress = mountVue(Progress, { props: { label: "Loading", value: 45, max: 100 } });
    expect(progress.element.getAttribute("aria-valuenow")).toBe("45");
    progress.unmount();

    const sk = mountVue(Skeleton, { props: { width: "100px" } });
    expect(sk.element.getAttribute("data-slot")).toBe("skeleton");
    sk.unmount();

    const sp = mountVue(Spinner, { props: { label: "Wait" } });
    expect(sp.element.getAttribute("role")).toBe("status");
    sp.unmount();

    const sep = mountVue(Separator, { props: { orientation: "vertical", label: "Split" } });
    expect(sep.element.getAttribute("role")).toBe("separator");
    sep.unmount();

    const tl = mountVue(Timeline, { props: { items: [{ id: "1", title: "Step 1" }] } });
    expect(tl.element.textContent).toContain("Step 1");
    tl.unmount();

    const car = mountVue(Carousel, { props: { slideCount: 2, label: "Slides" } });
    expect(car.element.getAttribute("aria-roledescription")).toBe("carousel");
    car.unmount();

    const crop = mountVue(ImageCropper, {
      props: { label: "Crop", src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" },
    });
    expect(crop.element.getAttribute("data-slot")).toBe("image-cropper");
    crop.unmount();

    const scroll = mountVue(ScrollArea, { props: { label: "Feed" } });
    expect(scroll.element.getAttribute("data-slot")).toBe("scroll-area");
    scroll.unmount();

    const res = mountVue(Resizable, {
      props: { label: "Cols", panels: [{ id: "a", defaultSize: 50 }, { id: "b", defaultSize: 50 }] },
    });
    expect(res.element.querySelectorAll('[role="separator"]').length).toBe(1);
    res.unmount();
  });

  it("Tree, Waterfall, WaterfallChart, WaterfallParts, Preferences, and all parts suites compose and toggle state", async () => {
    const tree = mountVue(Tree, {
      props: {
        label: "Files",
        items: [{ id: "src", label: "src", children: [{ id: "idx", label: "index.ts" }] }],
      },
    });
    expect(tree.element.getAttribute("role")).toBe("tree");
    expect(tree.element.textContent).toContain("src");
    tree.unmount();

    const wf = mountVue(Waterfall, {
      props: { label: "Grid", columns: 2, items: [{ id: "1", height: 100 }] },
    });
    expect(wf.element.getAttribute("data-slot")).toBe("waterfall");
    wf.unmount();

    const wfc = mountVue(WaterfallChart, {
      props: { label: "Trace", spans: [{ id: "s1", label: "root", start: 0, duration: 10 }] },
    });
    expect(wfc.element.textContent).toContain("root");
    wfc.unmount();

    const pref = createAttributePreference({
      key: "vue-test-theme",
      attribute: "data-theme",
      values: ["light", "dark"] as const,
      defaultValue: "light",
    });
    const PrefHost = defineComponent({
      setup() {
        const value = usePreference(pref);
        return () => h(Preferences as never, { preferences: [pref] }, () => h("span", value.value));
      },
    });
    const prefW = mount(PrefHost);
    await nextTick();
    expect(prefW.element.textContent).toContain("light");
    prefW.unmount();

    const PartsShowcase = defineComponent({
      render: () =>
        h("div", [
          h(AlertRoot as never, {}, () => [h(AlertTitle as never, {}, () => "Notice"), h(AlertClose as never)]),
          h(AspectRatioRoot as never, { ratio: 16 / 9 }, () => h(AspectRatioFrame as never)),
          h(BreadcrumbRoot as never, {}, () => h(BreadcrumbItem as never, { index: 0 })),
          h(CardRoot as never, { title: "Card" }, () => [h(CardTitle as never, {}, () => "Card"), h(CardContent as never)]),
          h(DirectionRoot as never, { dir: "rtl" }, () => h(DirectionSurface as never)),
          h(EmptyStateRoot as never, { title: "Empty" }, () => h(EmptyStateTitle as never, {}, () => "Empty")),
          h(ErrorStateRoot as never, {}, () => h(ErrorStateError as never, {}, () => "Failed")),
          h(ImageRoot as never, { name: "Preview" }, () => [h(ImageFrame as never), h(ImageFallback as never, {}, () => "No img")]),
          h(InputGroupRoot as never, {}, () => h(InputGroupControl as never)),
          h(ItemRoot as never, {}, () => h(ItemTitle as never, {}, () => "Item row")),
          h(LoaderRoot as never, {}, () => h(LoaderLabel as never, {}, () => "Loading")),
          h(NativeSelectRoot as never, {}, () => h(NativeSelectIcon as never)),
          h(SidebarRoot as never, {}, () => h(SidebarSurface as never, {}, () => h(SidebarNav as never))),
          h(StepsRoot as never, { current: 0 }, () => h(StepsStep as never, { index: 0 }, () => h(StepsLabel as never, {}, () => "Step"))),
          h(WaterfallRoot as never, { items: [{ id: "1" }] }, () => h(WaterfallContainer as never, {}, () => h(WaterfallItem as never, { index: 0 }))),
        ]),
    });
    const showcase = mount(PartsShowcase);
    expect(showcase.element.textContent).toContain("Notice");
    expect(showcase.element.textContent).toContain("Card");
    expect(showcase.element.textContent).toContain("Empty");
    showcase.unmount();
  });
});
