# Never Twice — support agents that remember

ContextCon: Remember Everything (YugabyteDB × HackerEarth), theme 02
**Agentic support — Never Solve It Twice**.

If one agent fixed it yesterday, every agent knows it today. Never Twice is
a three-agent support team for a real Indonesian software seller (WhatsApp
gateway + dynamic QRIS products) sharing one governed memory:

- **Triage** searches shared memory *before* anyone solves anything.
- **Resolver** answers from a verified runbook when memory is confident,
  escalates honestly when it is not, and writes every human-confirmed fix
  back to memory so the next agent reuses it instead of re-solving it.
- **Auditor** records a decision trace for every ticket — which agent did
  what, which memory record was reused, and how many context tokens were
  saved versus stuffing every runbook into the prompt.

No answer is invented: unknown issues escalate, and every reused answer
names its source record.

## Memory backend: Meko

Production memory is a **Meko datapack** (YugabyteDB context engine) over
its MCP endpoint. Set:

```sh
MEKO_API_KEY=...        # from Meko Cloud Settings > API Keys (free tier)
MEKO_DATAPACK_ID=...    # your datapack
MEKO_MCP_URL=https://mcp.mekodata.ai/mcp   # optional, this is the default
npm start
```

Writes go through the MCP `memory_add` tool and reads through
`context_search`, both scoped to the datapack, so every agent and human on
the project shares the same memory, knowledge, and decision traces.

Without those variables the app runs on a clearly-labelled in-process
fallback store so judges can demo offline. The UI badge always states which
backend is active; the fallback is never presented as Meko.

## Run it

```sh
npm test     # 4 tests: memory reuse, learn-once, honest escalation, MCP calls
npm run demo # scripted tickets, including a repeat ticket answered from memory
npm start    # http://localhost:4173
```

Node.js ≥ 20, zero dependencies.

## Measured token story

The auditor compares, per ticket, the tokens needed to stuff *all* runbooks
into a prompt against the retrieved slice actually used. On the seeded
demo the repeat-ticket flow reuses a learned fix with a 69% smaller context
than full stuffing (see `npm run demo` output). Numbers are computed from
our own records at runtime, not quoted from marketing material.

## Architecture

```
ticket ─▶ triage ──context_search──▶ Meko datapack (shared memory)
             │                              ▲
             ▼                              │ memory_add (confirmed fix)
          resolver ──answer/escalate──▶ auditor ──▶ decision trace + tokens
```

- `src/memory.js` — `MekoMemory` (MCP JSON-RPC) and `LocalMemory` behind
  one interface.
- `src/agents.js` — triage / resolver / auditor, seeded verified runbooks
  for WA gateway blast queue, QRIS expiry, and webhook idempotency.
- `src/server.js` + `public/` — zero-dependency web UI and JSON API.

## AI disclosure

Built with AI agent assistance under human direction for ContextCon. The
products and support scenarios are real; runbook contents are written from
the seller's product behaviour. No customer data is included.
