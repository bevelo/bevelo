import { createElement, lazy } from "react";
import type { Experiment } from "../types";
import { OfficialFrame, ExternalDependency } from "./official-boundary";
const App0 = lazy(() => import("./official/_conditionalDraggable").then((module) => ({ default: module.App })));
const App1 = lazy(() => import("./official/_dragClickable").then((module) => ({ default: module.App })));
const App2 = lazy(() => import("./official/_dragConstraintChanges").then((module) => ({ default: module.App })));
const App3 = lazy(() => import("./official/_dragConstraints").then((module) => ({ default: module.App })));
const App4 = lazy(() => import("./official/_dragConstraintsRef").then((module) => ({ default: module.App })));
const App5 = lazy(() => import("./official/_dragConstraintsRefScale").then((module) => ({ default: module.App })));
const App6 = lazy(() => import("./official/_dragConstraintsRefSmallerThanChild").then((module) => ({ default: module.App })));
const App7 = lazy(() => import("./official/_dragContainingInput").then((module) => ({ default: module.App })));
const App8 = lazy(() => import("./official/_dragControls").then((module) => ({ default: module.App })));
const App9 = lazy(() => import("./official/_dragDevice").then((module) => ({ default: module.App })));
const App10 = lazy(() => import("./official/_dragExternalControl").then((module) => ({ default: module.App })));
const App11 = lazy(() => import("./official/_dragOverdrag").then((module) => ({ default: module.App })));
const App12 = lazy(() => import("./official/_dragPropagation").then((module) => ({ default: module.App })));
const App13 = lazy(() => import("./official/_dragSetState").then((module) => ({ default: module.App })));
const App14 = lazy(() => import("./official/_layoutDragTransform").then((module) => ({ default: module.App })));
const App15 = lazy(() => import("./official/_layoutTransform").then((module) => ({ default: module.App })));
const App16 = lazy(() => import("./official/_SVG-layout-animation-correction").then((module) => ({ default: module.App })));
const App17 = lazy(() => import("./official/animate-stress-empty-transforms").then((module) => ({ default: module.App })));
const App18 = lazy(() => import("./official/animate-stress-external-motion-value").then((module) => ({ default: module.App })));
const App19 = lazy(() => import("./official/animate-stress-headless-color").then((module) => ({ default: module.App })));
const App20 = lazy(() => import("./official/animate-stress-headless-x").then((module) => ({ default: module.App })));
const App21 = lazy(() => import("./official/AnimatePresence-image-gallery").then((module) => ({ default: module.App })));
const App22 = lazy(() => import("./official/AnimatePresence-layout-animations-siblings").then((module) => ({ default: module.App })));
const App23 = lazy(() => import("./official/AnimatePresence-notifications-list-pop").then((module) => ({ default: module.App })));
const App24 = lazy(() => import("./official/AnimatePresence-notifications-list").then((module) => ({ default: module.App })));
const App25 = lazy(() => import("./official/AnimatePresence-parallel-children").then((module) => ({ default: module.App })));
const App26 = lazy(() => import("./official/AnimatePresence-siblings").then((module) => ({ default: module.App })));
const App27 = lazy(() => import("./official/AnimatePresence-switch").then((module) => ({ default: module.App })));
const App28 = lazy(() => import("./official/AnimatePresence-variants").then((module) => ({ default: module.App })));
const App29 = lazy(() => import("./official/AnimatePresence-wait").then((module) => ({ default: module.App })));
const App30 = lazy(() => import("./official/AnimatePresence").then((module) => ({ default: module.App })));
const App31 = lazy(() => import("./official/Animation-animate").then((module) => ({ default: module.App })));
const App32 = lazy(() => import("./official/Animation-batch-read-writes").then((module) => ({ default: module.App })));
const App33 = lazy(() => import("./official/Animation-between-value-types-x").then((module) => ({ default: module.App })));
const App34 = lazy(() => import("./official/Animation-between-value-types").then((module) => ({ default: module.App })));
const App35 = lazy(() => import("./official/Animation-boxShadow").then((module) => ({ default: module.App })));
const App36 = lazy(() => import("./official/Animation-cleanup").then((module) => ({ default: module.App })));
const App37 = lazy(() => import("./official/Animation-CSS-variables").then((module) => ({ default: module.App })));
const App38 = lazy(() => import("./official/Animation-display-visibility").then((module) => ({ default: module.App })));
const App39 = lazy(() => import("./official/Animation-filter").then((module) => ({ default: module.App })));
const App40 = lazy(() => import("./official/Animation-height-auto-display-none").then((module) => ({ default: module.App })));
const App41 = lazy(() => import("./official/Animation-height-auto-padding").then((module) => ({ default: module.App })));
const App42 = lazy(() => import("./official/Animation-height-auto-rotate-scale").then((module) => ({ default: module.App })));
const App43 = lazy(() => import("./official/Animation-keyframes").then((module) => ({ default: module.App })));
const App44 = lazy(() => import("./official/Animation-layout-delay-children").then((module) => ({ default: module.App })));
const App45 = lazy(() => import("./official/Animation-layout-nested-position").then((module) => ({ default: module.App })));
const App46 = lazy(() => import("./official/Animation-layout-scale-correction").then((module) => ({ default: module.App })));
const App47 = lazy(() => import("./official/Animation-layout-seperate-children").then((module) => ({ default: module.App })));
const App48 = lazy(() => import("./official/Animation-layout-size").then((module) => ({ default: module.App })));
const App49 = lazy(() => import("./official/Animation-layout-text-size").then((module) => ({ default: module.App })));
const App50 = lazy(() => import("./official/Animation-layout-transform-template").then((module) => ({ default: module.App })));
const App51 = lazy(() => import("./official/Animation-layout-update-stress").then((module) => ({ default: module.App })));
const App52 = lazy(() => import("./official/Animation-repeat-spring").then((module) => ({ default: module.App })));
const App53 = lazy(() => import("./official/Animation-reverse").then((module) => ({ default: module.App })));
const App54 = lazy(() => import("./official/Animation-spring-css").then((module) => ({ default: module.App })));
const App55 = lazy(() => import("./official/Animation-stagger-custom").then((module) => ({ default: module.App })));
const App56 = lazy(() => import("./official/Animation-stagger").then((module) => ({ default: module.App })));
const App57 = lazy(() => import("./official/Animation-stress-mount").then((module) => ({ default: module.App })));
const App58 = lazy(() => import("./official/Animation-transition-tween").then((module) => ({ default: module.App })));
const App59 = lazy(() => import("./official/Animation-useAnimate-initial-transform").then((module) => ({ default: module.App })));
const App60 = lazy(() => import("./official/Animation-variants").then((module) => ({ default: module.App })));
const App62 = lazy(() => import("./official/Benchmark-cold-start-motion").then((module) => ({ default: module.App })));
const App63 = lazy(() => import("./official/Drag-block-viewport-conditionally").then((module) => ({ default: module.App })));
const App64 = lazy(() => import("./official/Drag-constraints-ref-small-container-layout").then((module) => ({ default: module.App })));
const App65 = lazy(() => import("./official/Drag-constraints-ref-small-container").then((module) => ({ default: module.App })));
const App66 = lazy(() => import("./official/Drag-constraints-ref").then((module) => ({ default: module.App })));
const App67 = lazy(() => import("./official/Drag-constraints-relative").then((module) => ({ default: module.App })));
const App68 = lazy(() => import("./official/Drag-constraints-resize").then((module) => ({ default: module.App })));
const App69 = lazy(() => import("./official/Drag-draggable").then((module) => ({ default: module.App })));
const App70 = lazy(() => import("./official/Drag-external-handlers").then((module) => ({ default: module.App })));
const App71 = lazy(() => import("./official/Drag-nested").then((module) => ({ default: module.App })));
const App72 = lazy(() => import("./official/Drag-SharedLayout").then((module) => ({ default: module.App })));
const App73 = lazy(() => import("./official/Drag-svg-viewbox").then((module) => ({ default: module.App })));
const App74 = lazy(() => import("./official/Drag-svg").then((module) => ({ default: module.App })));
const App75 = lazy(() => import("./official/Drag-to-reorder").then((module) => ({ default: module.App })));
const App76 = lazy(() => import("./official/Drag-useDragControls-snapToCursor").then((module) => ({ default: module.App })));
const App77 = lazy(() => import("./official/Drag-useDragControls").then((module) => ({ default: module.App })));
const App78 = lazy(() => import("./official/Events-onTap").then((module) => ({ default: module.App })));
const App79 = lazy(() => import("./official/Events-pan").then((module) => ({ default: module.App })));
const App80 = lazy(() => import("./official/Events-whileFocus-variants").then((module) => ({ default: module.App })));
const App81 = lazy(() => import("./official/Events-whileFocus").then((module) => ({ default: module.App })));
const App82 = lazy(() => import("./official/Events-whileHover-unit-conversion").then((module) => ({ default: module.App })));
const App83 = lazy(() => import("./official/Events-whileHover").then((module) => ({ default: module.App })));
const App84 = lazy(() => import("./official/Events-whileTap-cancel-on-scroll").then((module) => ({ default: module.App })));
const App85 = lazy(() => import("./official/Events-whileTap-global").then((module) => ({ default: module.App })));
const App86 = lazy(() => import("./official/Events-whileTap-variants").then((module) => ({ default: module.App })));
const App87 = lazy(() => import("./official/Events-whileTap").then((module) => ({ default: module.App })));
const App88 = lazy(() => import("./official/layout-memory").then((module) => ({ default: module.App })));
const App89 = lazy(() => import("./official/Layout-Projection-correct-style-border-radius").then((module) => ({ default: module.App })));
const App90 = lazy(() => import("./official/Layout-Projection-custom-values").then((module) => ({ default: module.App })));
const App91 = lazy(() => import("./official/Layout-Projection-scale-correction-border-radius").then((module) => ({ default: module.App })));
const App92 = lazy(() => import("./official/Layout-Projection-scale-correction-shadow").then((module) => ({ default: module.App })));
const App93 = lazy(() => import("./official/Layout-Projection-scale-position").then((module) => ({ default: module.App })));
const App94 = lazy(() => import("./official/Layout-Projection-scale-size").then((module) => ({ default: module.App })));
const App95 = lazy(() => import("./official/Layout-rotate").then((module) => ({ default: module.App })));
const App96 = lazy(() => import("./official/Layout-skew").then((module) => ({ default: module.App })));
const App97 = lazy(() => import("./official/layout-stress-limit-propagation").then((module) => ({ default: module.App })));
const App98 = lazy(() => import("./official/layout-stress-scale-correction").then((module) => ({ default: module.App })));
const App99 = lazy(() => import("./official/layout-stress-scroll").then((module) => ({ default: module.App })));
const App100 = lazy(() => import("./official/layout-stress-subtree").then((module) => ({ default: module.App })));
const App101 = lazy(() => import("./official/layout-stress-transform-only").then((module) => ({ default: module.App })));
const App102 = lazy(() => import("./official/layout-stress-transform").then((module) => ({ default: module.App })));
const App103 = lazy(() => import("./official/layout-stress-translate").then((module) => ({ default: module.App })));
const App104 = lazy(() => import("./official/layout-stress").then((module) => ({ default: module.App })));
const App105 = lazy(() => import("./official/Layout-SVG").then((module) => ({ default: module.App })));
const App106 = lazy(() => import("./official/LazyMotion-async").then((module) => ({ default: module.App })));
const App107 = lazy(() => import("./official/LazyMotion-sync").then((module) => ({ default: module.App })));
const App108 = lazy(() => import("./official/motion-custom-tag").then((module) => ({ default: module.App })));
const App109 = lazy(() => import("./official/MotionConfig-isStatic").then((module) => ({ default: module.App })));
const App110 = lazy(() => import("./official/MotionConfig-nonce").then((module) => ({ default: module.App })));
const App111 = lazy(() => import("./official/Pinch-photo").then((module) => ({ default: module.App })));
const App112 = lazy(() => import("./official/Prop-ref").then((module) => ({ default: module.App })));
const App113 = lazy(() => import("./official/Prop-style").then((module) => ({ default: module.App })));
const App114 = lazy(() => import("./official/Reorder-grid-variable-width").then((module) => ({ default: module.App })));
const App115 = lazy(() => import("./official/Reorder-grid").then((module) => ({ default: module.App })));
const App116 = lazy(() => import("./official/Shared-layout-continuity-crossfade").then((module) => ({ default: module.App })));
const App117 = lazy(() => import("./official/Shared-layout-continuity").then((module) => ({ default: module.App })));
const App118 = lazy(() => import("./official/Shared-layout-lightbox-crossfade").then((module) => ({ default: module.App })));
const App119 = lazy(() => import("./official/Shared-layout-lightbox").then((module) => ({ default: module.App })));
const App120 = lazy(() => import("./official/Shared-layout-lists").then((module) => ({ default: module.App })));
const App121 = lazy(() => import("./official/Shared-layout-motion-value-continuity").then((module) => ({ default: module.App })));
const App122 = lazy(() => import("./official/Shared-layout-nested-inset-elements-no-layout").then((module) => ({ default: module.App })));
const App123 = lazy(() => import("./official/Shared-layout-nested-inset-elements").then((module) => ({ default: module.App })));
const App124 = lazy(() => import("./official/Shared-layout-reparenting-transform-template").then((module) => ({ default: module.App })));
const App125 = lazy(() => import("./official/Shared-layout-reparenting").then((module) => ({ default: module.App })));
const App126 = lazy(() => import("./official/Shared-layout-rotate").then((module) => ({ default: module.App })));
const App127 = lazy(() => import("./official/Shared-layout-sibling-to-child").then((module) => ({ default: module.App })));
const App128 = lazy(() => import("./official/Shared-layout-skew").then((module) => ({ default: module.App })));
const App129 = lazy(() => import("./official/Shared-layout-toggle-details").then((module) => ({ default: module.App })));
const App130 = lazy(() => import("./official/SVG-layout-animation").then((module) => ({ default: module.App })));
const App131 = lazy(() => import("./official/SVG-MotionValue").then((module) => ({ default: module.App })));
const App132 = lazy(() => import("./official/SVG-path").then((module) => ({ default: module.App })));
const App133 = lazy(() => import("./official/SVG-Text-MotionValue-Child").then((module) => ({ default: module.App })));
const App134 = lazy(() => import("./official/SVG-transform").then((module) => ({ default: module.App })));
const App135 = lazy(() => import("./official/SVG-without-initial-values").then((module) => ({ default: module.App })));
const App136 = lazy(() => import("./official/transition-arc-playground").then((module) => ({ default: module.App })));
const App137 = lazy(() => import("./official/transition-arc-spring-playground").then((module) => ({ default: module.App })));
const App138 = lazy(() => import("./official/useAnimatedState").then((module) => ({ default: module.App })));
const App139 = lazy(() => import("./official/useAnimation").then((module) => ({ default: module.App })));
const App140 = lazy(() => import("./official/useInstantTransition").then((module) => ({ default: module.App })));
const App141 = lazy(() => import("./official/usePresence").then((module) => ({ default: module.App })));
const App142 = lazy(() => import("./official/useReducedMotion").then((module) => ({ default: module.App })));
const App143 = lazy(() => import("./official/useScroll").then((module) => ({ default: module.App })));
const App144 = lazy(() => import("./official/useSpring").then((module) => ({ default: module.App })));
const App145 = lazy(() => import("./official/useTransform-with-useLayoutEffect").then((module) => ({ default: module.App })));
const App146 = lazy(() => import("./official/useVelocity").then((module) => ({ default: module.App })));
const App147 = lazy(() => import("./official/useViewportScroll").then((module) => ({ default: module.App })));
const App148 = lazy(() => import("./official/variants-race").then((module) => ({ default: module.App })));
const App149 = lazy(() => import("./official/WAAPI-background-color").then((module) => ({ default: module.App })));
const App150 = lazy(() => import("./official/WAAPI-interrupt").then((module) => ({ default: module.App })));
const App151 = lazy(() => import("./official/WAAPI-opacity-orchestration").then((module) => ({ default: module.App })));
const App152 = lazy(() => import("./official/WAAPI-opacity").then((module) => ({ default: module.App })));

export interface OfficialEntry {
  readonly id: string;
  readonly category: string;
  readonly Component: Experiment["Component"];
  readonly dependency?: string;
}

export const OFFICIAL_ENTRIES: readonly OfficialEntry[] = [
  { id: "_conditionalDraggable", category: "Internal", Component: App0 },
  { id: "_dragClickable", category: "Internal", Component: App1 },
  { id: "_dragConstraintChanges", category: "Internal", Component: App2 },
  { id: "_dragConstraints", category: "Internal", Component: App3 },
  { id: "_dragConstraintsRef", category: "Internal", Component: App4 },
  { id: "_dragConstraintsRefScale", category: "Internal", Component: App5 },
  { id: "_dragConstraintsRefSmallerThanChild", category: "Internal", Component: App6 },
  { id: "_dragContainingInput", category: "Internal", Component: App7 },
  { id: "_dragControls", category: "Internal", Component: App8 },
  { id: "_dragDevice", category: "Internal", Component: App9 },
  { id: "_dragExternalControl", category: "Internal", Component: App10 },
  { id: "_dragOverdrag", category: "Internal", Component: App11 },
  { id: "_dragPropagation", category: "Internal", Component: App12 },
  { id: "_dragSetState", category: "Internal", Component: App13 },
  { id: "_layoutDragTransform", category: "Internal", Component: App14 },
  { id: "_layoutTransform", category: "Internal", Component: App15 },
  { id: "_SVG-layout-animation-correction", category: "Internal", Component: App16 },
  { id: "animate-stress-empty-transforms", category: "Internal", Component: App17 },
  { id: "animate-stress-external-motion-value", category: "Internal", Component: App18 },
  { id: "animate-stress-headless-color", category: "Internal", Component: App19 },
  { id: "animate-stress-headless-x", category: "Internal", Component: App20 },
  { id: "AnimatePresence-image-gallery", category: "Presence", Component: App21 },
  { id: "AnimatePresence-layout-animations-siblings", category: "Presence", Component: App22 },
  { id: "AnimatePresence-notifications-list-pop", category: "Presence", Component: App23 },
  { id: "AnimatePresence-notifications-list", category: "Presence", Component: App24 },
  { id: "AnimatePresence-parallel-children", category: "Presence", Component: App25 },
  { id: "AnimatePresence-siblings", category: "Presence", Component: App26 },
  { id: "AnimatePresence-switch", category: "Presence", Component: App27 },
  { id: "AnimatePresence-variants", category: "Presence", Component: App28 },
  { id: "AnimatePresence-wait", category: "Presence", Component: App29 },
  { id: "AnimatePresence", category: "Other", Component: App30 },
  { id: "Animation-animate", category: "Animation", Component: App31 },
  { id: "Animation-batch-read-writes", category: "Animation", Component: App32 },
  { id: "Animation-between-value-types-x", category: "Animation", Component: App33 },
  { id: "Animation-between-value-types", category: "Animation", Component: App34 },
  { id: "Animation-boxShadow", category: "Animation", Component: App35 },
  { id: "Animation-cleanup", category: "Animation", Component: App36 },
  { id: "Animation-CSS-variables", category: "Animation", Component: App37 },
  { id: "Animation-display-visibility", category: "Animation", Component: App38 },
  { id: "Animation-filter", category: "Animation", Component: App39 },
  { id: "Animation-height-auto-display-none", category: "Animation", Component: App40 },
  { id: "Animation-height-auto-padding", category: "Animation", Component: App41 },
  { id: "Animation-height-auto-rotate-scale", category: "Animation", Component: App42 },
  { id: "Animation-keyframes", category: "Animation", Component: App43 },
  { id: "Animation-layout-delay-children", category: "Animation", Component: App44 },
  { id: "Animation-layout-nested-position", category: "Animation", Component: App45 },
  { id: "Animation-layout-scale-correction", category: "Animation", Component: App46 },
  { id: "Animation-layout-seperate-children", category: "Animation", Component: App47 },
  { id: "Animation-layout-size", category: "Animation", Component: App48 },
  { id: "Animation-layout-text-size", category: "Animation", Component: App49 },
  { id: "Animation-layout-transform-template", category: "Animation", Component: App50 },
  { id: "Animation-layout-update-stress", category: "Animation", Component: App51 },
  { id: "Animation-repeat-spring", category: "Animation", Component: App52 },
  { id: "Animation-reverse", category: "Animation", Component: App53 },
  { id: "Animation-spring-css", category: "Animation", Component: App54 },
  { id: "Animation-stagger-custom", category: "Animation", Component: App55 },
  { id: "Animation-stagger", category: "Animation", Component: App56 },
  { id: "Animation-stress-mount", category: "Animation", Component: App57 },
  { id: "Animation-transition-tween", category: "Animation", Component: App58 },
  { id: "Animation-useAnimate-initial-transform", category: "Animation", Component: App59 },
  { id: "Animation-variants", category: "Animation", Component: App60 },
  { id: "Benchmark-cold-start-gsap", category: "Internal", Component: () => createElement(ExternalDependency, { id: "official-Benchmark-cold-start-gsap", name: "gsap + @gsap/react（ui-next 未安装）" }), dependency: "gsap + @gsap/react（ui-next 未安装）" },
  { id: "Benchmark-cold-start-motion", category: "Internal", Component: App62 },
  { id: "Drag-block-viewport-conditionally", category: "Drag", Component: App63 },
  { id: "Drag-constraints-ref-small-container-layout", category: "Drag", Component: App64 },
  { id: "Drag-constraints-ref-small-container", category: "Drag", Component: App65 },
  { id: "Drag-constraints-ref", category: "Drag", Component: App66 },
  { id: "Drag-constraints-relative", category: "Drag", Component: App67 },
  { id: "Drag-constraints-resize", category: "Drag", Component: App68 },
  { id: "Drag-draggable", category: "Drag", Component: App69 },
  { id: "Drag-external-handlers", category: "Drag", Component: App70 },
  { id: "Drag-nested", category: "Drag", Component: App71 },
  { id: "Drag-SharedLayout", category: "Drag", Component: App72 },
  { id: "Drag-svg-viewbox", category: "Drag", Component: App73 },
  { id: "Drag-svg", category: "Drag", Component: App74 },
  { id: "Drag-to-reorder", category: "Drag", Component: App75 },
  { id: "Drag-useDragControls-snapToCursor", category: "Drag", Component: App76 },
  { id: "Drag-useDragControls", category: "Drag", Component: App77 },
  { id: "Events-onTap", category: "Gestures", Component: App78 },
  { id: "Events-pan", category: "Gestures", Component: App79 },
  { id: "Events-whileFocus-variants", category: "Gestures", Component: App80 },
  { id: "Events-whileFocus", category: "Gestures", Component: App81 },
  { id: "Events-whileHover-unit-conversion", category: "Gestures", Component: App82 },
  { id: "Events-whileHover", category: "Gestures", Component: App83 },
  { id: "Events-whileTap-cancel-on-scroll", category: "Gestures", Component: App84 },
  { id: "Events-whileTap-global", category: "Gestures", Component: App85 },
  { id: "Events-whileTap-variants", category: "Gestures", Component: App86 },
  { id: "Events-whileTap", category: "Gestures", Component: App87 },
  { id: "layout-memory", category: "Layout", Component: App88 },
  { id: "Layout-Projection-correct-style-border-radius", category: "Layout", Component: App89 },
  { id: "Layout-Projection-custom-values", category: "Layout", Component: App90 },
  { id: "Layout-Projection-scale-correction-border-radius", category: "Layout", Component: App91 },
  { id: "Layout-Projection-scale-correction-shadow", category: "Layout", Component: App92 },
  { id: "Layout-Projection-scale-position", category: "Layout", Component: App93 },
  { id: "Layout-Projection-scale-size", category: "Layout", Component: App94 },
  { id: "Layout-rotate", category: "Layout", Component: App95 },
  { id: "Layout-skew", category: "Layout", Component: App96 },
  { id: "layout-stress-limit-propagation", category: "Internal", Component: App97 },
  { id: "layout-stress-scale-correction", category: "Internal", Component: App98 },
  { id: "layout-stress-scroll", category: "Internal", Component: App99 },
  { id: "layout-stress-subtree", category: "Internal", Component: App100 },
  { id: "layout-stress-transform-only", category: "Internal", Component: App101 },
  { id: "layout-stress-transform", category: "Internal", Component: App102 },
  { id: "layout-stress-translate", category: "Internal", Component: App103 },
  { id: "layout-stress", category: "Layout", Component: App104 },
  { id: "Layout-SVG", category: "Layout", Component: App105 },
  { id: "LazyMotion-async", category: "Features", Component: App106 },
  { id: "LazyMotion-sync", category: "Features", Component: App107 },
  { id: "motion-custom-tag", category: "Other", Component: App108 },
  { id: "MotionConfig-isStatic", category: "Features", Component: App109 },
  { id: "MotionConfig-nonce", category: "Features", Component: App110 },
  { id: "Pinch-photo", category: "Features", Component: App111 },
  { id: "Prop-ref", category: "Other", Component: App112 },
  { id: "Prop-style", category: "Other", Component: App113 },
  { id: "Reorder-grid-variable-width", category: "Other", Component: App114 },
  { id: "Reorder-grid", category: "Other", Component: App115 },
  { id: "Shared-layout-continuity-crossfade", category: "Shared layout", Component: App116 },
  { id: "Shared-layout-continuity", category: "Shared layout", Component: App117 },
  { id: "Shared-layout-lightbox-crossfade", category: "Shared layout", Component: App118 },
  { id: "Shared-layout-lightbox", category: "Shared layout", Component: App119 },
  { id: "Shared-layout-lists", category: "Shared layout", Component: App120 },
  { id: "Shared-layout-motion-value-continuity", category: "Shared layout", Component: App121 },
  { id: "Shared-layout-nested-inset-elements-no-layout", category: "Shared layout", Component: App122 },
  { id: "Shared-layout-nested-inset-elements", category: "Shared layout", Component: App123 },
  { id: "Shared-layout-reparenting-transform-template", category: "Shared layout", Component: App124 },
  { id: "Shared-layout-reparenting", category: "Shared layout", Component: App125 },
  { id: "Shared-layout-rotate", category: "Shared layout", Component: App126 },
  { id: "Shared-layout-sibling-to-child", category: "Shared layout", Component: App127 },
  { id: "Shared-layout-skew", category: "Shared layout", Component: App128 },
  { id: "Shared-layout-toggle-details", category: "Shared layout", Component: App129 },
  { id: "SVG-layout-animation", category: "SVG", Component: App130 },
  { id: "SVG-MotionValue", category: "SVG", Component: App131 },
  { id: "SVG-path", category: "SVG", Component: App132 },
  { id: "SVG-Text-MotionValue-Child", category: "SVG", Component: App133 },
  { id: "SVG-transform", category: "SVG", Component: App134 },
  { id: "SVG-without-initial-values", category: "SVG", Component: App135 },
  { id: "transition-arc-playground", category: "Transitions", Component: App136 },
  { id: "transition-arc-spring-playground", category: "Transitions", Component: App137 },
  { id: "useAnimatedState", category: "Hooks", Component: App138 },
  { id: "useAnimation", category: "Hooks", Component: App139 },
  { id: "useInstantTransition", category: "Hooks", Component: App140 },
  { id: "usePresence", category: "Hooks", Component: App141 },
  { id: "useReducedMotion", category: "Hooks", Component: App142 },
  { id: "useScroll", category: "Hooks", Component: App143 },
  { id: "useSpring", category: "Hooks", Component: App144 },
  { id: "useTransform-with-useLayoutEffect", category: "Hooks", Component: App145 },
  { id: "useVelocity", category: "Hooks", Component: App146 },
  { id: "useViewportScroll", category: "Hooks", Component: App147 },
  { id: "variants-race", category: "Other", Component: App148 },
  { id: "WAAPI-background-color", category: "Other", Component: App149 },
  { id: "WAAPI-interrupt", category: "Other", Component: App150 },
  { id: "WAAPI-opacity-orchestration", category: "Other", Component: App151 },
  { id: "WAAPI-opacity", category: "Other", Component: App152 },
];

export const EXPERIMENTS: readonly Experiment[] = OFFICIAL_ENTRIES.map(({ id, category, Component, dependency }) => ({
  id: "official-" + id,
  group: "compat",
  title: id,
  blurb: "Motion 官方原样示例 · " + category + "。",
  tryThis: ["与 motion/dev/react/src/examples 中同名示例直接比较"],
  uses: ["Motion official source", category],
  Component: dependency === undefined
    ? () => createElement(OfficialFrame, { id: "official-" + id, component: Component })
    : () => createElement(ExternalDependency, { id: "official-" + id, name: dependency }),
  official: true,
  category,
  sourceFile: id + ".tsx",
  ...(dependency === undefined ? {} : { dependency }),
}));
