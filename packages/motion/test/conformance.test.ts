import { runMotionConformance } from "./conformance";
import * as motionApi from "../src/index";

// The runner an adapter mirrors; the suite imports nothing from this package.
runMotionConformance(motionApi);
