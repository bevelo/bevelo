import { createElement } from "react";
import type { Experiment } from "../types";
import { App as AnimationBoxShadow } from "./official/Animation-boxShadow";
import { App as AnimationBetweenValueTypes } from "./official/Animation-between-value-types";
import { App as AnimationBetweenValueTypesX } from "./official/Animation-between-value-types-x";
import { App as LayoutScalePosition } from "./official/Layout-Projection-scale-position";
import { App as LayoutScaleSize } from "./official/Layout-Projection-scale-size";
import { App as AnimationStagger } from "./official/Animation-stagger";
import { App as AnimatePresenceSwitch } from "./official/AnimatePresence-switch";
import { App as AnimatePresenceVariants } from "./official/AnimatePresence-variants";

const official = (id: string, Component: Experiment["Component"], uses: readonly string[]): Experiment => {
  const experimentId = "official-" + id;
  const OfficialExperiment = () => createElement(
    "div",
    { "data-example": experimentId, style: { display: "contents" } },
    createElement(Component),
  );
  return {
    id: experimentId,
    group: "compat",
    title: "Motion official · " + id,
    blurb: "Motion 仓库原样示例；唯一适配是 framer-motion import 指向 @ui-kit/react/compat。",
    tryThis: ["与 motion/dev/react/src/examples 中同名示例直接比较"],
    uses: ["Motion official source", ...uses],
    Component: OfficialExperiment,
  };
};

export const EXPERIMENTS: readonly Experiment[] = [
  official("Animation-boxShadow", AnimationBoxShadow, ["complex hex colours", "onTap"]),
  official("Animation-between-value-types", AnimationBetweenValueTypes, ["number → percentage → calc()", "useCycle"]),
  official("Animation-between-value-types-x", AnimationBetweenValueTypesX, ["numeric → calc() transform", "CSS variables"]),
  official("Layout-Projection-scale-position", LayoutScalePosition, ["layout=position", "duration: 3"]),
  official("Layout-Projection-scale-size", LayoutScaleSize, ["layout=size", "duration: 3"]),
  official("Animation-stagger", AnimationStagger, ["when", "staggerChildren", "staggerDirection"]),
  official("AnimatePresence-switch", AnimatePresenceSwitch, ["keyed exit", "onExitComplete"]),
  official("AnimatePresence-variants", AnimatePresenceVariants, ["exit variant propagation", "stagger()", "beforeChildren / afterChildren"]),
];
