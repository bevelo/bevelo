import * as React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";
import * as JSXRuntime from "react/jsx-runtime";

// The example bundles the docs serve from /examples import React through a
// shim that reads globalThis.__docsReact (see vite.examples.config.ts's
// docsReact plugin), so a page runs one React: this app's. This module is the
// other half of that contract; importing it anywhere before an example mounts
// is enough, and example-preview.tsx imports it for exactly that reason.
Object.assign(globalThis, {
  __docsReact: {
    react: React,
    "react/jsx-runtime": JSXRuntime,
    "react-dom": ReactDOM,
    "react-dom/client": ReactDOMClient,
  },
});
