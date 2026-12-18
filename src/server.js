import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { memoryFromEnv } from "./memory.js";
import { SupportTeam } from "./agents.js";

const root = fileURLToPath(new URL("../public", import.meta.url));
const team = new SupportTeam(memoryFromEnv());
await team.seed();

const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "POST" && url.pathname === "/api/tickets") {
      const { subject, body, confirmedFix } = await readJson(req);
      if (!subject || !body) return json(res, 400, { error: "subject and body are required" });
      return json(res, 200, await team.resolve({ subject, body }, { confirmedFix }));
    }
    if (req.method === "GET" && url.pathname === "/api/state") {
      return json(res, 200, {
        backend: team.memory.kind,
        memories: await team.memory.all(),
        traces: team.traces,
      });
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const data = await readFile(join(root, file));
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    json(res, 404, { error: "not found" });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 4173;
  server.listen(port, () => console.log(`Never Twice on http://localhost:${port} (memory: ${team.memory.kind})`));
}
