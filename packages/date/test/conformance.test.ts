import { runDateConformance } from "./conformance";
import * as dateApi from "../src/index";

// The runner: the same suite file an adapter package would call with its own
// implementation. Keeping this file trivial is the point — the tests live in
// conformance.ts and do not import this package directly.
runDateConformance(dateApi);
