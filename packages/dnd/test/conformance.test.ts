import { runDndConformance } from "./conformance";
import * as dndApi from "../src/index";

// The runner an adapter mirrors; the suite imports nothing from this package.
runDndConformance(dndApi);
