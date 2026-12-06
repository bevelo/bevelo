import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite-plus";

/**
 * The direct-candidate probe's own config: it runs one file that mounts every
 * component the static scan calls ready, and prints where that fails. It is not
 * part of the suite — a probe reports, a suite gates — so it is a config of its
 * own rather than a second include in the package's.
 */
export default defineConfig({
  resolve: { conditions: ["dev", "development", ...defaultClientConditions] },
  ssr: { resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] } },
  test: {
    include: ["test/direct-candidates.probe.tsx"],
    environment: "jsdom",
  },
});
