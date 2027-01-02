// Whether a push to main can take the result of the pull request it merges.
//
// A pull request run tests the merge of its branch into main, and leaves an artifact
// named after the two git trees involved: main's before the change and the merged
// one. A push with the same two trees merges exactly what that run tested. The run
// covered only what its change can affect, so main must have passed before it too.
//
// Anything missing or in doubt means a full run.

import { execFileSync } from "node:child_process";

const WORKFLOW = ".github/workflows/ci.yml";
const PACKAGE_MANIFEST = /^packages\/[^/]+\/package\.json$/u;
/** Commits of main to read: the change, and the releases that may sit under it. */
const DEPTH = 20;

/** The artifact a run leaves once the change from tree `base` to tree `merged` passed. */
export const recordName = (base, merged) => `ci-passed-${base}-${merged}`;

const withoutVersion = (text) => JSON.stringify({ ...JSON.parse(text), version: undefined });

/** release.yml pushes its version bumps with the workflow token, which starts no CI run. */
const isRelease = ({ changes }) =>
  changes.length > 0 &&
  changes.every(
    ({ file, before, after }) =>
      PACKAGE_MANIFEST.test(file) && before !== undefined && after !== undefined && withoutVersion(before) === withoutVersion(after),
  );

/** Forks can upload artifacts of any name from their own runs, so only this repository's branches count. */
const isTrusted = (run) =>
  run.conclusion === "success" && run.event === "pull_request" && run.path === WORKFLOW && run.head_repository?.id === run.repository.id;

/**
 * The passed pull request run that tested the newest commit of `history`, or why there is none.
 * `history` is main's first-parent line, newest first.
 */
export function reusableRun({ history, artifacts, run, passedOnMain }) {
  const [merged, base] = history;
  if (base === undefined) return { because: "the commit has no parent in this checkout" };

  const found = artifacts(recordName(base.tree, merged.tree))
    .filter(({ expired }) => !expired)
    .map((artifact) => run(artifact.workflow_run.id))
    .find(isTrusted);
  if (found === undefined) return { because: "no pull request run passed on this change" };

  const before = history.slice(1).find((commit) => !isRelease(commit));
  if (before === undefined || !passedOnMain(before.sha)) return { because: "main had not passed before this change" };
  return { run: found };
}

const git = (root, ...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });

/** The record of the merge checked out at `root`, whose first parent is the base branch. */
export const recordOf = (root) => recordName(...git(root, "rev-parse", "HEAD^1^{tree}", "HEAD^{tree}").trim().split("\n"));

/** `reusableRun` for the commit checked out at `root`, asking GitHub about `repository` through `gh`. */
export function reusableRunOf(root, repository) {
  const api = (path) => JSON.parse(execFileSync("gh", ["api", `repos/${repository}/actions/${path}`], { encoding: "utf8", maxBuffer: 1 << 28 }));
  const contentOf = (commit, file) => {
    try {
      return git(root, "show", `${commit}:${file}`);
    } catch {
      return undefined;
    }
  };
  const history = git(root, "log", "--first-parent", `--max-count=${DEPTH}`, "--format=%H %T", "HEAD")
    .trim()
    .split("\n")
    .map((line) => {
      const [sha, tree] = line.split(" ");
      return {
        sha,
        tree,
        get changes() {
          return git(root, "diff", "--name-only", "--no-renames", "-z", `${sha}^1`, sha)
            .split("\0")
            .filter(Boolean)
            .map((file) => ({ file, before: contentOf(`${sha}^1`, file), after: contentOf(sha, file) }));
        },
      };
    });
  return reusableRun({
    history,
    artifacts: (name) => api(`artifacts?name=${name}`).artifacts,
    run: (id) => api(`runs/${id}`),
    passedOnMain: (sha) => api(`workflows/ci.yml/runs?head_sha=${sha}&branch=main&event=push&status=success`).total_count > 0,
  });
}
