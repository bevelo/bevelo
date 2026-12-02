# @bevelo/runtime

The live-DOM foundation the other packages share: one frame loop that runs every read job
before every compute job before every write job, one rect cache per document, one
environment (media queries, viewport, pixel ratio) and one pointer pipeline with
activation constraints. Globals and time are inputs, so jsdom, a server render and a
browser run the same code.

## Install

```sh
pnpm add @bevelo/runtime
```

## Usage

```ts
import { createManualFrameLoop } from "@bevelo/runtime";

const loop = createManualFrameLoop();
const log: string[] = [];

loop.job({ kind: "write", run: () => log.push("write") });
loop.job({ kind: "read", run: () => log.push("read") });

loop.request();
loop.advance(16);
// log is ["read", "write"]: reads always run before writes in a frame.
```

In a browser, `frameLoopOf(document)`, `environmentOf(document)` and `rectCacheOf(document)`
return that document's shared frame loop, environment and rect cache, each built on first
call; `disposeDocumentRuntime(document)` tears down whichever exist.

## Stability

Every module is `@stable` and follows semver.

## Docs

The repository is at https://github.com/bevelo/bevelo.
