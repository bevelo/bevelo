// The built server, on a port.
//
// `vite build` writes the app to dist/: the client half as static assets
// (dist/client) and the server half as dist/server/server.js, whose default
// export is a fetch handler ({ fetch(request) }). Next shipped `next start` and
// TanStack Start's build does not, so the runtime is here: three lines for the
// fetch handler, one middleware for the assets.
//
// The static middleware is not optional. TanStack Start renders the document but
// does not serve the files it references - a deployment puts dist/client behind a
// CDN or a static host - so without it every /assets/* request is a 404 and the
// page has no JavaScript at all: it renders as HTML and never hydrates. That was
// a real failure here before this line existed.
//
// The port is 5322 because 5320 is the playground; PORT and HOST override both
// for a deployment.
import { fileURLToPath } from "node:url";
import { staticMiddleware } from "srvx/static";
import handler from "./dist/server/server.js";
import { serve } from "srvx";

serve({
  middleware: [staticMiddleware({ dir: fileURLToPath(new URL("./dist/client", import.meta.url)) })],
  fetch: (request) => handler.fetch(request),
  port: Number(process.env.PORT ?? 5322),
  // The docs app is not meant to be exposed: localhost is the whole audience.
  hostname: process.env.HOST ?? "localhost",
});
