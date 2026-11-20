// The effects experiments — the vibedesign-tips demonstrations.
//
// Four files, fourteen demos: materials that are the point (buttons, corners,
// books, bubbles, holo, shockwave), media that reads pixels (ascii/dither,
// liquid glass), motion that moves pixels not layout (drag ripple, scroll
// cards, card delete), and states that changed component behaviour (loading,
// toast, cascade menu).

import type { Experiment } from "../types";
import {
  bookCards,
  continuousCorners,
  holoCard,
  messageBubbles,
  shockwave,
  skeuoButtons,
} from "./fx-materials";
import { asciiDither, liquidGlass } from "./fx-media";
import { cardDelete, dragRipple, scrollCards } from "./fx-motion";
import { cascadeMenu, loadingStates, toastDemo } from "./fx-states";

export const EXPERIMENTS: readonly Experiment[] = [
  skeuoButtons,
  continuousCorners,
  bookCards,
  messageBubbles,
  holoCard,
  shockwave,
  asciiDither,
  liquidGlass,
  dragRipple,
  scrollCards,
  cardDelete,
  loadingStates,
  toastDemo,
  cascadeMenu,
];
