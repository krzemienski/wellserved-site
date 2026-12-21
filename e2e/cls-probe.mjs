import { chromium } from "playwright";
const url = process.argv[2];
const b = await chromium.launch({ channel: "chrome", headless: true });
for (let i = 0; i < 12; i++) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries())
        window.__shifts.push({ value: +e.value.toFixed(4), t: Math.round(e.startTime), sources: e.sources.map((s) => ({ node: s.node ? (s.node.id ? "#" + s.node.id : s.node.nodeName + "." + (s.node.className || "")) : "?", prev: [s.previousRect.y, s.previousRect.height], cur: [s.currentRect.y, s.currentRect.height] })) });
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(2500);
  const s = await page.evaluate(() => window.__shifts);
  const total = s.reduce((a, x) => a + x.value, 0);
  console.log(`run${i} cls=${total.toFixed(4)} ${total ? JSON.stringify(s) : ""}`);
  await ctx.close();
}
await b.close();
