import type { Env } from "../env";

type Job = (env: Env) => Promise<Record<string, unknown>>;

/** Cron dispatch on controller.cron (§3.8) [S4]. Jobs are registered by the delivery step that ships them. */
export const CRON_JOBS: Record<string, { name: string; jobs: Job[] }> = {
  "0 8 * * *": { name: "daily", jobs: [] },
  "0 14 * * *": { name: "reminders", jobs: [] },
  "*/15 * * * *": { name: "exports", jobs: [] },
};

export async function runScheduled(cron: string, env: Env) {
  const entry = CRON_JOBS[cron];
  if (!entry) {
    console.log(JSON.stringify({ level: "warn", event: "cron_unknown", cron }));
    return;
  }
  const started = Date.now();
  const results: Record<string, unknown>[] = [];
  for (const job of entry.jobs) {
    try {
      results.push(await job(env));
    } catch (e) {
      results.push({ job: job.name, error: String(e).slice(0, 200) });
    }
  }
  console.log(JSON.stringify({ event: "cron", cron, name: entry.name, duration_ms: Date.now() - started, results }));
  return results;
}
