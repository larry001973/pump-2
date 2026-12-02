import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 8888);
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

async function loadLocalAdminKey() {
  if (process.env.PUMP_ADMIN_KEY) return;

  let contents;
  try {
    contents = await readFile(path.join(projectRoot, ".env.local"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  const assignment = contents.match(/^\s*(?:export\s+)?PUMP_ADMIN_KEY\s*=\s*(.*?)\s*$/m);
  if (!assignment) return;

  const rawValue = assignment[1];
  const quoted = (rawValue.startsWith('"') && rawValue.endsWith('"'))
    || (rawValue.startsWith("'") && rawValue.endsWith("'"));
  const value = quoted ? rawValue.slice(1, -1) : rawValue.replace(/\s+#.*$/, "").trim();
  if (!value) throw new Error("PUMP_ADMIN_KEY in .env.local must not be empty.");
  process.env.PUMP_ADMIN_KEY = value;
}

await loadLocalAdminKey();
process.env.PUMP_LOCAL_DEV = "1";
if (!process.env.PUMP_ADMIN_KEY) {
  process.env.PUMP_ADMIN_KEY = randomBytes(32).toString("hex");
  console.log(`Local admin key: ${process.env.PUMP_ADMIN_KEY}`);
}

const [{ default: tokens }, { default: holders }, { default: ogImage }] = await Promise.all([
  import("../netlify/functions/tokens.mjs"),
  import("../netlify/functions/holders.mjs"),
  import("../netlify/functions/og-image.mjs"),
]);

const functionHandlers = new Map([
  ["/.netlify/functions/tokens", tokens],
  ["/.netlify/functions/holders", holders],
  ["/.netlify/functions/og-image", ogImage],
  ["/og-image", ogImage],
]);

async function toWebRequest(incoming) {
  const url = new URL(incoming.url, `http://${incoming.headers.host || "localhost"}`);
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const method = incoming.method || "GET";
  if (method === "GET" || method === "HEAD") return new Request(url, { method, headers });
  const chunks = [];
  for await (const chunk of incoming) chunks.push(chunk);
  return new Request(url, { method, headers, body: Buffer.concat(chunks) });
}

async function serveFunction(incoming, outgoing, handler) {
  try {
    const response = await handler(await toWebRequest(incoming));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error("Local function failed:", error);
    outgoing.writeHead(500, { "content-type": "application/json; charset=utf-8" });
    outgoing.end(JSON.stringify({ error: "Local function failed. Check the terminal output." }));
  }
}

async function serveStatic(incoming, outgoing, pathname) {
  if (incoming.method !== "GET" && incoming.method !== "HEAD") {
    outgoing.writeHead(405, { allow: "GET, HEAD" });
    outgoing.end();
    return;
  }
  const requestedPath = pathname === "/" ? "index.html" : pathname === "/admin" ? "admin.html" : pathname === "/project" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(projectRoot, requestedPath);
  const relativePath = path.relative(projectRoot, filePath);
  if (!filePath.startsWith(`${projectRoot}${path.sep}`)
    || relativePath.split(path.sep).some((segment) => segment.startsWith("."))) {
    outgoing.writeHead(403);
    outgoing.end("Forbidden");
    return;
  }
  try {
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile()) throw new Error("Not a file");
    outgoing.writeHead(200, {
      "content-type": contentTypes[path.extname(filePath)] || "application/octet-stream",
      "content-length": fileInfo.size,
    });
    if (incoming.method === "HEAD") outgoing.end();
    else createReadStream(filePath).pipe(outgoing);
  } catch {
    outgoing.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    outgoing.end("Not found");
  }
}

const server = createServer((incoming, outgoing) => {
  const url = new URL(incoming.url || "/", `http://${incoming.headers.host || "localhost"}`);
  const handler = functionHandlers.get(url.pathname);
  if (handler) {
    void serveFunction(incoming, outgoing, handler);
    return;
  }
  void serveStatic(incoming, outgoing, url.pathname);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Local app ready at http://localhost:${port}`);
  console.log("Admin page: http://localhost:8888/admin.html");
  console.log("Imported tokens are stored in .local-data/tokens.json.");
});
