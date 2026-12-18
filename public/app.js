const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function refresh() {
  const state = await (await fetch("/api/state")).json();
  $("backend").textContent = state.backend === "meko-cloud"
    ? "memory: Meko Cloud datapack (shared by every agent)"
    : "memory: local demo fallback — set MEKO_API_KEY + MEKO_DATAPACK_ID for Meko Cloud";
  $("memories").innerHTML = state.memories.map((m) => `<li><strong>${esc(m.title)}</strong><br><small>${esc(m.id)} · learned by ${esc(m.agent)}</small></li>`).join("");
  $("traces").innerHTML = state.traces.slice().reverse().map((t) =>
    `<li><strong>${esc(t.ticket)}</strong> <span class="tag">${esc(t.category)}</span><br><small>${t.steps.map((s) => `${esc(s.agent)}:${esc(s.action)}`).join(" → ")} · ${t.tokens.savedPct}% fewer context tokens</small></li>`).join("");
}

$("send").addEventListener("click", async () => {
  const res = await fetch("/api/tickets", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ subject: $("subject").value, body: $("body").value, confirmedFix: $("fix").value || null }),
  });
  const data = await res.json();
  $("result").innerHTML = data.error
    ? `<p>${esc(data.error)}</p>`
    : `<p><span class="tag">${esc(data.category)}</span> ${data.source ? `<small>source ${esc(data.source)}</small>` : ""}</p><p>${esc(data.answer)}</p><p><small>Trace ${esc(data.trace.id)} · baseline ${data.trace.tokens.baselineStuffing} tokens vs retrieved ${data.trace.tokens.retrievedSlice} (${data.trace.tokens.savedPct}% saved)</small></p>`;
  refresh();
});

refresh();
