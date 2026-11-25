import "server-only";
import { hashPassword } from "better-auth/crypto";
import { db } from "./db";
import { env } from "./env";

/** Shared sign-in password for the pitch prototype, or null when the real invite flow is on. */
export function demoLoginPassword() {
  const value = env.DEMO_LOGIN_PASSWORD?.trim();
  return value || null;
}

/** The same floor Better Auth enforces (auth.ts) — shared here so any other direct password
 *  write (e.g. Superadmin resetting an Admin's password) checks against the same policy. */
export function minPasswordLength() {
  const demo = demoLoginPassword();
  return demo ? Math.min(8, demo.length) : 10;
}

/** Creates or replaces the Better Auth credential so this user can sign in with the shared password. */
export async function setDemoLoginPassword(userId: string) {
  const plain = demoLoginPassword();
  if (!plain) return false;
  await setUserPassword(userId, plain);
  await db.user.update({
    where: { id: userId },
    data: { emailVerified: true, mustChangePassword: false },
  });
  return true;
}

/** Creates or replaces the Better Auth credential with an arbitrary password — the one place
 *  outside Better Auth's own reset flow that writes a password hash directly. Used when an
 *  administrator sets someone's password for them (no access to the old one, unlike a
 *  self-service change), so callers are expected to force mustChangePassword themselves. */
export async function setUserPassword(userId: string, plain: string) {
  const password = await hashPassword(plain);
  const existing = await db.account.findFirst({ where: { userId, providerId: "credential" } });
  if (existing) await db.account.update({ where: { id: existing.id }, data: { password } });
  else await db.account.create({ data: { userId, providerId: "credential", accountId: userId, password } });
}
