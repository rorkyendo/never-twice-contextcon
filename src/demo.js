import { LocalMemory } from "./memory.js";
import { SupportTeam } from "./agents.js";

const team = new SupportTeam(new LocalMemory());
await team.seed();

const tickets = [
  { subject: "Blast campaign stuck QUEUED since this morning", body: "WhatsApp gateway blast to 400 contacts, device shows connected but campaign never leaves QUEUED." },
  { subject: "Customer paid after QRIS expired", body: "Dynamic QRIS code expired in 15 minutes, customer wants to pay the same order." },
  { subject: "API returns 429 on message send", body: "Starter plan hitting rate limit when sending bursts." },
];

for (const ticket of tickets) {
  const fix = ticket.subject.includes("429")
    ? "Starter plan allows 1,000 API calls/day and burst sending is capped per device. Fix: pace sends with the built-in delay queue (campaign scheduling) instead of raw API bursts, or upgrade the plan for a higher daily cap. Retrying a 429 immediately makes the window worse."
    : null;
  const result = await team.resolve(ticket, { confirmedFix: fix });
  console.log(`\n# ${ticket.subject}\n[${result.category}] ${result.answer}\nTrace: ${result.trace.steps.map((s) => `${s.agent}:${s.action}`).join(" -> ")} | tokens saved ${result.trace.tokens.savedPct}%`);
}

// Second time the 429 ticket arrives, a different agent answers from memory.
const again = await team.resolve({ subject: "429 rate limit again on send", body: "Same API 429 burst problem as yesterday." });
console.log(`\n# Repeat ticket\n[${again.category}] source=${again.source}\n${again.answer}`);
