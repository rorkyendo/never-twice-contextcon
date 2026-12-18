import test from "node:test";
import assert from "node:assert/strict";
import { LocalMemory, MekoMemory } from "../src/memory.js";
import { SupportTeam } from "../src/agents.js";

test("known issue is answered from shared memory with a trace", async () => {
  const team = new SupportTeam(new LocalMemory());
  await team.seed();
  const r = await team.resolve({ subject: "Blast QUEUED", body: "whatsapp gateway blast campaign queued device" });
  assert.equal(r.category, "known-issue");
  assert.match(r.answer, /Reconnect/);
  assert.equal(r.trace.steps[0].action, "context_search");
  assert.ok(r.trace.tokens.savedPct > 0);
});

test("new fix is learned once, then reused by the next agent", async () => {
  const team = new SupportTeam(new LocalMemory());
  await team.seed();
  const first = await team.resolve(
    { subject: "API 429 burst", body: "rate limit sending bursts" },
    { confirmedFix: "Pace sends with the delay queue; do not retry 429 immediately." },
  );
  assert.equal(first.category, "new-issue");
  const second = await team.resolve({ subject: "429 again", body: "api rate limit burst send" });
  assert.equal(second.category, "known-issue");
  assert.match(second.answer, /delay queue/);
});

test("unknown issue without a confirmed fix escalates, never invents", async () => {
  const team = new SupportTeam(new LocalMemory());
  await team.seed();
  const r = await team.resolve({ subject: "Printer on fire", body: "office printer smoke" });
  assert.equal(r.category, "new-issue");
  assert.match(r.answer, /Escalated/);
});

test("Meko backend calls MCP tools with datapack and bearer key", async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ result: { ok: true } }) };
  };
  const meko = new MekoMemory({ apiKey: "test-key", datapackId: "dp_1", fetchImpl });
  await meko.remember({ title: "T", body: "B", tags: ["x"], agent: "resolver" });
  assert.equal(calls[0].body.params.name, "memory_add");
  assert.equal(calls[0].body.params.arguments.datapack_id, "dp_1");
  assert.equal(calls[0].opts.headers.authorization, "Bearer test-key");
});
