import type { Env } from "../env";
import { deleteStaleDrafts, expireInfoRequests, g6Check, purgeDecidedDocuments } from "./daily";
import { buildExports, runDeletions } from "./account";
import { sendReminders } from "./reminders";

type Job = (env: Env) => Promise<Record<string, unknown>>;

/** Cron dispatch on controller.cron (§3.8) [S4]. Jobs are registered by the delivery step that ships them. */
export const CRON_JOBS: Record<string, { name: string; jobs: Job[] }> = {
  "0 8 * * *": { name: "daily", jobs: [purgeDecidedDocuments, expireInfoRequests, deleteStaleDrafts, runDeletions, g6Check] },
  "0 14 * * *": { name: "reminders", jobs: [sendReminders] },
  "*/15 * * * *": { name: "exports", jobs: [buildExports] },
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
