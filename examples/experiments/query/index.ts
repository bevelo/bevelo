// The query experiments, in reading order.

import type { Experiment } from "../types";
import { experiment as queryFeed } from "./query-feed";
import { experiment as queryParallel } from "./query-parallel";

export const EXPERIMENTS: readonly Experiment[] = [queryFeed, queryParallel];
