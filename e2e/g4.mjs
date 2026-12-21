// G4: 200 sequential GET /api/v1/verify/:token from this client; p95 total response time ≤ 300 ms.
// Paced to 29/min so the PRD's own 30/min/IP verify limit (§4.8 #3) never trips.
import { BASE, d1, http, mintCardToken, runDir, save, makeLog } from "./lib.mjs";
const dir = runDir(2);
const log = makeLog(dir);
const trace = await (await fetch(`${BASE}/cdn-cgi/trace`)).text();
const where = Object.fromEntries(trace.trim().split("\n").map((l) => l.split("=")));
log(`client: colo=${where.colo} loc=${where.loc} (ip not recorded)`);
d1("DELETE FROM rate_limits");
const token = mintCardToken(9001, 1);
const times = [];
const statuses = {};
for (let i = 0; i < 200; i++) {
  const t0 = performance.now();
  const res = await fetch(`${BASE}/api/v1/verify/${token}`);
  await res.arrayBuffer();
  const ms = performance.now() - t0;
  times.push(ms);
  statuses[res.status] = (statuses[res.status] ?? 0) + 1;
  const wait = 2070 - ms;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}
const sorted = [...times].sort((a, b) => a - b);
const pct = (p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
const out = { n: times.length, statuses, p50: +pct(50).toFixed(1), p95: +pct(95).toFixed(1), p99: +pct(99).toFixed(1), max: +sorted.at(-1).toFixed(1), client: { colo: where.colo, loc: where.loc }, pass: times.length === 200 && statuses[200] === 200 && pct(95) <= 300, timesMs: times.map((t) => +t.toFixed(1)) };
save(dir, "g4-latency.json", out);
log(`G4 n=${out.n} statuses=${JSON.stringify(statuses)} p50=${out.p50} p95=${out.p95} p99=${out.p99} max=${out.max} pass=${out.pass}`);
void http;
