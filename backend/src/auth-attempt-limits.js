import { applyRateLimitResult, createRateLimitMiddleware } from "./rate-limit-service.js";

const maxAccountAttempts = 10;
const accountWindowMs = 60 * 60 * 1000;

export const authIpLimit = createRateLimitMiddleware({
  action: "auth.ip",
  limit: 20,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (req) => req.ip,
  message: "认证请求过于频繁，请稍后再试。",
});

export function createAccountAttemptLimiter({ now = Date.now, maxAccounts = 10_000 } = {}) {
  const accounts = new Map();

  return (key, ip) => {
    const time = now();
    const account = accounts.get(key);
    if (account?.lockedUntil > time) return account.lockedUntil;

    const attempts = account?.attempts.filter(({ at }) => at > time - accountWindowMs) ?? [];
    const shouldLock = attempts.length === maxAccountAttempts && attempts.some((attempt) => attempt.ip !== ip);

    if (!account && accounts.size >= maxAccounts) {
      let earliestUnlock = Infinity;
      for (const [candidate, entry] of accounts) {
        if (!entry.lockedUntil || entry.lockedUntil <= time) {
          accounts.delete(candidate);
          break;
        }
        earliestUnlock = Math.min(earliestUnlock, entry.lockedUntil);
      }
      if (accounts.size >= maxAccounts) return earliestUnlock;
    }
    accounts.delete(key);

    if (shouldLock) {
      const lockedUntil = time + accountWindowMs;
      accounts.set(key, { lockedUntil, attempts: [] });
      return lockedUntil;
    }

    attempts.push({ at: time, ip });
    accounts.set(key, { attempts: attempts.slice(-maxAccountAttempts) });
    return null;
  };
}

const checkKnownAccount = createAccountAttemptLimiter();
const checkUnknownIdentifier = createAccountAttemptLimiter();

export function enforceAuthAccountLimit(req, res, accountId, identifier) {
  const ip = req.ip || "anonymous";
  const resetAt = accountId ? checkKnownAccount(accountId, ip) : checkUnknownIdentifier(identifier, ip);
  if (!resetAt) return;
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  applyRateLimitResult(res, {
    action: "auth.account",
    message: "登录尝试过于频繁，请稍后再试。",
    result: { limited: true, limit: maxAccountAttempts, remaining: 0, retryAfterSeconds, resetAt },
  });
}
