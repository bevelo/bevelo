// The virtual-list experiments, in reading order.

import type { Experiment } from "../types";
import { experiment as virtualChat } from "./virtual-chat";

export const EXPERIMENTS: readonly Experiment[] = [virtualChat];
