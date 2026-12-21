// Repro for intermittent S10 "Couldn't check right now": load /v/<token> repeatedly, log any non-200 verify response.
import { BASE, d1, launch, mintCardToken, newPage } from "./lib.mjs";
d1("DELETE FROM rate_limits");
const token = mintCardToken(9001, 1);
const b = await launch();
let bad = 0;
for (let i = 0; i < 25; i++) {
  const page = await newPage(b, "phone");
  const seen = [];
  page.on("response", async (r) => r.url().includes("/api/v1/verify/") && seen.push({ status: r.status(), body: (await r.text().catch(() => "")).slice(0, 200), rid: r.headers()["x-request-id"] }));
  page.on("requestfailed", (r) => r.url().includes("/api/v1/verify/") && seen.push({ failed: r.failure()?.errorText }));
  await page.goto(`${BASE}/v/${token}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.querySelector("#result [aria-busy=true]"), null, { timeout: 15000 }).catch(() => {});
  const text = await page.locator("#result").innerText();
  const ok = text.includes("Valid member");
  if (!ok) bad++;
  console.log(`load${i} ${ok ? "OK " : "BAD"} ${JSON.stringify(seen)}${ok ? "" : " text=" + text.replace(/\n/g, " | ")}`);
  await page.context().close();
  await new Promise((r) => setTimeout(r, 2100));
}
await b.close();
console.log(`bad=${bad}/25`);
