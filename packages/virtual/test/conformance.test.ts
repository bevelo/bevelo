import { runVirtualConformance } from "./conformance";
import * as virtualApi from "../src/live/index";

// The runner an adapter mirrors; the suite itself imports nothing from this
// package directly, only through the api it is handed.
runVirtualConformance(virtualApi);
