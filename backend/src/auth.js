import crypto from "crypto";
import { promisify } from "util";
import { config } from "./config.js";
import { query } from "./db.js";
import { HttpError } from "./http-error.js";

const pbkdf2Async = promisify(crypto.pbkdf2);
const passwordIterations = 310000;
// Keep enough headroom for future password-cost increases while bounding the
// work an attacker can force by supplying a polluted stored hash.
const maxPasswordIterations = 1000000;
const passwordKeyLength = 32;
const passwordDigest = "sha256";

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("base64url");
  const key = await pbkdf2Async(
    password,
    salt,
    passwordIterations,
    passwordKeyLength,
    passwordDigest,
  );

  return `pbkdf2$${passwordIterations}$${salt}$${key.toString("base64url")}`;
}

export async function verifyPassword(password, storedHash) {
  const [scheme, iterationsText, salt, storedKey] = String(storedHash || "").split("$");
  if (scheme !== "pbkdf2" || !iterationsText || !salt || !storedKey) return false;

  if (!/^\d+$/.test(iterationsText)) return false;
  const iterations = Number(iterationsText);
  if (
    !Number.isSafeInteger(iterations)
    || iterations < 1
    || iterations > maxPasswordIterations
  ) return false;

  const expected = Buffer.from(storedKey, "base64url");
  if (expected.length !== passwordKeyLength) return false;
  const actual = await pbkdf2Async(password, salt, iterations, expected.length, passwordDigest);

  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

export const activeSessionFilter = `s.revoked_at IS NULL
  AND s.expires_at > statement_timestamp()
  AND (s.audience = 'app' OR COALESCE(s.last_used_at, s.created_at) > statement_timestamp() - INTERVAL '2 hours')`;

export async function getActiveRealtimeSessionIds(sessionIds) {
  if (!sessionIds.length) return new Set();
  const rows = await query(
    `SELECT s.id FROM auth_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ANY(?::bpchar[]) AND ${activeSessionFilter} AND u.status = 'active'`,
    [sessionIds],
  );
  return new Set(rows.map(row => row.id));
}

export function createPlainToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function sessionExpiryDate(audience) {
  if (audience === "admin") {
    return new Date(Date.now() + config.auth.adminSessionTtlHours * 60 * 60 * 1000);
  }
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + config.auth.sessionTtlDays);
  return expiresAt;
}

const sessionUserColumns = `
  s.id AS session_id,
  s.expires_at,
  s.audience,
  u.id,
  u.login_name,
  u.email,
  u.phone_number,
  u.display_name,
  u.ai_id_random,
  u.friend_code,
  u.role,
  u.admin_permissions,
  u.presence_mode,
  u.created_at`;

export async function getSessionUserFromToken(token, { requireAdminSession = false } = {}) {
  const plainToken = String(token || "").trim();
  if (!plainToken) throw new HttpError(401, "Authentication required");

  const tokenHash = hashToken(plainToken);
  const [user] = requireAdminSession
    ? await query(
      `UPDATE auth_sessions s
       SET last_used_at = GREATEST(s.last_used_at, statement_timestamp())
       FROM users u
       WHERE u.id = s.user_id AND u.status = 'active'
         AND s.token_hash = ? AND s.audience = 'admin' AND ${activeSessionFilter}
       RETURNING ${sessionUserColumns}`,
      [tokenHash],
    )
    : await query(
      `SELECT ${sessionUserColumns}
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE u.status = 'active' AND s.token_hash = ? AND ${activeSessionFilter}`,
      [tokenHash],
    );
  if (!user) throw new HttpError(401, "Invalid session");

  // Shared endpoints can validate an admin session without extending its idle deadline.
  if (user.audience === "app") {
    await query("UPDATE auth_sessions SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?", [
      user.session_id,
    ]);
  }

  return {
    sessionId: user.session_id,
    expiresAt: user.expires_at,
    user: {
      id: user.id,
      loginName: user.login_name || null,
      email: user.email,
      phoneNumber: user.phone_number || null,
      displayName: user.display_name,
      aiId: user.ai_id_random,
      friendCode: user.friend_code,
      role: user.role,
      adminPermissions: typeof user.admin_permissions === "string"
        ? JSON.parse(user.admin_permissions || "[]")
        : user.admin_permissions || [],
      presenceMode: ["online", "offline", "hidden"].includes(user.presence_mode)
        ? user.presence_mode
        : "online",
      createdAt: user.created_at,
    },
  };
}

export async function authenticate(req, _res, next) {
  try {
    const header = req.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const requireAdminSession = /^\/api\/admin(?:\/|$)/i.test(req.path);
    const session = await getSessionUserFromToken(token, { requireAdminSession });
    req.user = session.user;
    req.sessionId = session.sessionId;
    next();
  } catch (error) {
    next(error);
  }
}

export function hasAdminPermission(user, permission) {
  if (user?.role !== "admin") return false;
  const permissions = Array.isArray(user.adminPermissions) ? user.adminPermissions : [];
  return permissions.includes("*") || permissions.includes(permission);
}

export function assertAdminAccountMutationAllowed(actor, { targetRole = "user", requestedRole = "user" } = {}) {
  if ((targetRole === "admin" || requestedRole === "admin") && !hasAdminPermission(actor, "*")) {
    throw new HttpError(403, "Super admin permission required");
  }
}

export function requireAdmin(permission = "admin:access") {
  return (req, _res, next) => {
    if (!hasAdminPermission(req.user, permission)) {
      next(new HttpError(403, "Admin permission required"));
      return;
    }

    next();
  };
}
