import { estimateTokens } from "./memory.js";

// Three cooperating agents over one shared memory (the Meko datapack in
// production). No LLM key is required: resolution is retrieval + verified
// runbooks, so every answer is traceable to a memory record. An LLM can be
// layered on top later; the memory contract stays the same.

export const SEED_RUNBOOKS = [
  {
    title: "WhatsApp gateway: blast campaign stuck in QUEUED",
    body: "Cause: the device session lost its socket after a phone network switch, so the campaign worker holds messages in QUEUED. Fix: open Devices, press Reconnect on the affected device, wait for status CONNECTED, then resume the campaign. Messages already queued are not duplicated because the worker dedupes by message id. Verified on WA Gateway Starter 2-device plan.",
    tags: ["whatsapp", "gateway", "blast", "queued", "campaign", "device", "reconnect"],
    agent: "resolver",
  },
  {
    title: "QRIS dynamic code expired before customer paid",
    body: "Dynamic QRIS codes expire after 15 minutes by design. Fix: regenerate the code from the same order id; the unique-amount suffix stays reserved for that order, and the webhook fires once on the successful payment only. Never reuse an expired QR image in a chat thread.",
    tags: ["qris", "dynamic", "expired", "webhook", "payment", "regenerate"],
    agent: "resolver",
  },
  {
    title: "Webhook deliveries failing with HTTP 500 from customer server",
    body: "Cause: customer endpoint throws on duplicate event ids. Fix: make the handler idempotent keyed by event id, return 200 for already-processed events, and replay missed events from the dashboard instead of asking support to resend.",
    tags: ["webhook", "500", "idempotent", "replay", "delivery"],
    agent: "resolver",
  },
];

let traceSeq = 0;

export class SupportTeam {
  constructor(memory) {
    this.memory = memory;
    this.traces = [];
  }

  async seed() {
    for (const runbook of SEED_RUNBOOKS) await this.memory.remember(runbook);
  }

  // Agent 1: triage. Classifies and searches shared memory BEFORE solving.
  async triage(ticket) {
    const found = await this.memory.search(`${ticket.subject} ${ticket.body}`, 5);
    const best = found[0] ?? null;
    return {
      category: best && best.score >= 0.25 ? "known-issue" : "new-issue",
      matches: found,
      best,
    };
  }

  // Agent 2: resolver. Answers from memory when confident; otherwise drafts
  // an escalation and, once a human confirms the fix, writes it back so the
  // next agent never solves it twice.
  async resolve(ticket, { confirmedFix = null } = {}) {
    const traceId = `trace_${++traceSeq}`;
    const started = Date.now();
    const { category, matches, best } = await this.triage(ticket);
    const steps = [
      { agent: "triage", action: "context_search", detail: `${matches.length} shared-memory match(es), best score ${best ? best.score.toFixed(2) : "0"}` },
    ];
    let answer;
    let source = null;
    if (best && best.score >= 0.25) {
      answer = best.body;
      source = best.id;
      steps.push({ agent: "resolver", action: "answer_from_memory", detail: `reused ${best.id} (${best.title})` });
    } else if (confirmedFix) {
      const saved = await this.memory.remember({
        title: ticket.subject,
        body: confirmedFix,
        tags: ticket.tags ?? [],
        agent: "resolver",
        traceId,
      });
      answer = confirmedFix;
      source = saved.id;
      steps.push({ agent: "resolver", action: "memory_add", detail: `learned new fix as ${saved.id}; every agent knows it now` });
    } else {
      answer = "No verified fix in shared memory yet. Escalated to a human; the confirmed fix will be written back to memory.";
      steps.push({ agent: "resolver", action: "escalate", detail: "no confident memory match" });
    }

    // Agent 3: auditor. Records the decision trace + token accounting:
    // baseline = stuffing every runbook into the prompt; actual = only the
    // retrieved slice. This is the ContextCon token-efficiency story,
    // measured on our own data instead of quoted from a slide.
    const all = await this.memory.all();
    const baselineTokens = estimateTokens(all.map((r) => `${r.title}\n${r.body}`).join("\n\n"));
    const retrievedTokens = estimateTokens(matches.map((r) => `${r.title}\n${r.body}`).join("\n\n"));
    const trace = {
      id: traceId,
      ticket: ticket.subject,
      category,
      source,
      steps,
      tokens: {
        baselineStuffing: baselineTokens,
        retrievedSlice: retrievedTokens,
        savedPct: baselineTokens ? Math.round((1 - retrievedTokens / baselineTokens) * 100) : 0,
      },
      backend: this.memory.kind,
      ms: Date.now() - started,
    };
    steps.push({ agent: "auditor", action: "decision_trace", detail: `${trace.tokens.savedPct}% fewer context tokens than stuffing all runbooks` });
    this.traces.push(trace);
    return { answer, category, source, trace };
  }
}
