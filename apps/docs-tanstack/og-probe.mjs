
import { ImageResponse } from "takumi-js/response";
import React from "react";
const res = new ImageResponse(
  React.createElement("div", { style: { width: "100%", height: "100%", display: "flex", backgroundColor: "#fafafa", color: "#0a0a0a", fontSize: 72, alignItems: "center", justifyContent: "center" } }, "ui-kit"),
  { width: 1200, height: 630 },
);
await res.ready;
const buf = new Uint8Array(await res.arrayBuffer());
console.log("status", res.status, "type", res.headers.get("content-type"), "bytes", buf.length);
const magic = [...buf.slice(0,8)].map(b=>b.toString(16)).join(" ");
console.log("magic", magic);
