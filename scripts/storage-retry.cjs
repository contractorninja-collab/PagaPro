/**
 * Retry for the seeders' storage calls.
 *
 * Production builds re-seed document templates from Supabase Storage, and a
 * single slow answer ("The connection to the database timed out") used to fail
 * the whole deploy. Transient failures are retried with backoff; anything else,
 * and a transient failure that outlasts every attempt, is still thrown — the
 * seeders rely on a failed read aborting rather than being taken as "absent"
 * and republishing a template version.
 */

const DEFAULT_DELAYS_MS = [1000, 2000, 4000];

const TRANSIENT_MESSAGE =
  /timed?\s?out|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|EPIPE|socket hang up|fetch failed|network|temporarily unavailable|too many requests|bad gateway|service unavailable|gateway time/i;

/** True for errors worth another try: timeouts, 429/5xx, dropped connections. */
function isTransientStorageError(error) {
  if (!error) return false;
  const status = Number(error.statusCode ?? error.status ?? NaN);
  if (status === 429 || status === 408 || (status >= 500 && status < 600)) return true;
  const text = `${error.message ?? ""} ${error.code ?? ""} ${error.cause?.code ?? ""} ${error.cause?.message ?? ""}`;
  return TRANSIENT_MESSAGE.test(text);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `attempt` until it succeeds, it fails with a non-transient error, or the
 * delays run out. `attempt` may throw or return `{ error }` (the storage-js
 * shape); a returned transient error is retried the same as a thrown one, and
 * the final result is handed back untouched for the caller to interpret.
 */
async function withStorageRetry(label, attempt, options = {}) {
  const delays = options.delaysMs ?? DEFAULT_DELAYS_MS;
  const log = options.log ?? ((line) => console.warn(line));
  const wait = options.sleep ?? sleep;

  for (let i = 0; ; i++) {
    let result;
    try {
      result = await attempt();
    } catch (err) {
      if (i >= delays.length || !isTransientStorageError(err)) throw err;
      log(`[seed-storage] ${label}: ${err.message} — retry ${i + 1}/${delays.length} in ${delays[i]}ms`);
      await wait(delays[i]);
      continue;
    }
    const returned = result && typeof result === "object" ? result.error : null;
    if (returned && i < delays.length && isTransientStorageError(returned)) {
      log(`[seed-storage] ${label}: ${returned.message} — retry ${i + 1}/${delays.length} in ${delays[i]}ms`);
      await wait(delays[i]);
      continue;
    }
    return result;
  }
}

module.exports = { isTransientStorageError, withStorageRetry, DEFAULT_DELAYS_MS };
