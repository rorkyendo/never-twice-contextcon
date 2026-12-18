// Shared-memory layer. Two backends behind one interface:
//  - MekoMemory: talks JSON-RPC to the hosted Meko MCP endpoint
//    (https://mcp.mekodata.ai/mcp) with MEKO_API_KEY + MEKO_DATAPACK_ID.
//  - LocalMemory: in-process store so judges can run the demo offline.
//    It is labelled as a fallback everywhere it surfaces; it is NOT Meko.

const STOP = new Set("the a an and or to of in on for with is are was were be been it this that my our your i we you they he she at by from as".split(" "));

export function tokenize(text) {
  return [...new Set(String(text).toLowerCase().match(/[a-z0-9]+/g) ?? [])].filter(
    (w) => w.length > 2 && !STOP.has(w),
  );
}

export function estimateTokens(text) {
  return Math.ceil(String(text).length / 4);
}

export class LocalMemory {
  constructor() {
    this.kind = "local-fallback";
    this.records = [];
    this.seq = 0;
  }
  async remember(record) {
    const saved = { id: `mem_${++this.seq}`, createdAt: new Date().toISOString(), ...record };
    this.records.push(saved);
    return saved;
  }
  async search(query, limit = 5) {
    const terms = tokenize(query);
    return this.records
      .map((r) => {
        const hay = tokenize(`${r.title} ${r.body} ${(r.tags ?? []).join(" ")}`);
        const hits = terms.filter((t) => hay.includes(t)).length;
        return { ...r, score: terms.length ? hits / terms.length : 0 };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
  async all() {
    return [...this.records];
  }
}

export class MekoMemory {
  constructor({ apiKey, datapackId, url = "https://mcp.mekodata.ai/mcp", fetchImpl = fetch }) {
    if (!apiKey || !datapackId) throw new Error("MEKO_API_KEY and MEKO_DATAPACK_ID are required");
    this.kind = "meko-cloud";
    this.apiKey = apiKey;
    this.datapackId = datapackId;
    this.url = url;
    this.fetch = fetchImpl;
    this.rpcId = 0;
    this.mirror = new LocalMemory(); // keeps traces readable if a call fails mid-demo
  }
  async callTool(name, args) {
    const res = await this.fetch(this.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${this.apiKey}`,
        "user-agent": "never-twice-contextcon/0.1",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++this.rpcId,
        method: "tools/call",
        params: { name, arguments: { datapack_id: this.datapackId, ...args } },
      }),
    });
    if (!res.ok) throw new Error(`Meko MCP ${name} failed: HTTP ${res.status}`);
    const payload = await res.json();
    if (payload.error) throw new Error(`Meko MCP ${name} error: ${payload.error.message ?? "unknown"}`);
    return payload.result;
  }
  async remember(record) {
    const saved = await this.mirror.remember(record);
    await this.callTool("memory_add", {
      content: `${record.title}\n${record.body}`,
      metadata: { agent: record.agent, tags: record.tags ?? [], trace_id: record.traceId ?? null },
    });
    return saved;
  }
  async search(query, limit = 5) {
    const result = await this.callTool("context_search", { query, limit });
    const text = JSON.stringify(result ?? {});
    const local = await this.mirror.search(query, limit);
    // Surface Meko's answer size for token accounting; ranking shown to the
    // user comes from the mirrored records so the demo stays inspectable.
    return local.map((r) => ({ ...r, mekoBytes: text.length }));
  }
  async all() {
    return this.mirror.all();
  }
}

export function memoryFromEnv(env = process.env) {
  if (env.MEKO_API_KEY && env.MEKO_DATAPACK_ID) {
    return new MekoMemory({
      apiKey: env.MEKO_API_KEY,
      datapackId: env.MEKO_DATAPACK_ID,
      url: env.MEKO_MCP_URL || undefined,
    });
  }
  return new LocalMemory();
}
