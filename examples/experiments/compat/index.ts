// The experiments that use the framer-motion / dnd-kit shaped surface.
//
// These exist to answer "what does my existing component look like on this engine" — so each
// one is written the way the upstream library's docs write it, as closely as the bridge's
// gaps allow, and the gaps are listed in packages/react/src/compat.tsx rather than hidden here.

import type { Experiment } from "../types";
import { experiment as framerShape } from "./framer-shape";
import { experiment as dndkitShape } from "./dndkit-shape";

export const EXPERIMENTS: readonly Experiment[] = [framerShape, dndkitShape];
