import { createServer } from "node:http";
import { extname } from "node:path";
import { argv, env } from "node:process";
import { webOutput } from "./web-output.mjs";

const { files, headers } = webOutput(
  argv[2] ?? env.MARGINBREAK_WEB_ROOT ?? "apps/web/dist",
);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".txt": "text/plain; charset=utf-8",
};

createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const path = request.url?.split("?")[0];
  const key = path === "/" ? "index.html" : path?.slice(1);
  const body = key && key !== "_headers" ? files.get(key) : undefined;
  if (!body) {
    response.writeHead(404).end();
    return;
  }
  response
    .writeHead(200, {
      ...headers,
      "Cache-Control": "no-store",
      "Content-Type": mime[extname(key)],
      "Content-Length": body.length,
    })
    .end(request.method === "HEAD" ? undefined : body);
}).listen(Number(env.MARGINBREAK_WEB_PORT ?? 4197), "127.0.0.1");
