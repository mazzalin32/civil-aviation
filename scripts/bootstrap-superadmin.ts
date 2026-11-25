/**
 * One-off: create (or update the password of) the platform Superadmin on whatever
 * DATABASE_URL is set when this runs — e.g. the live Neon DB via vercel.env, not the
 * local dev DB. Self-contained like prisma/seed.ts: no import of src/lib/* ("server-only").
 *
 * Usage:
 *   SUPERADMIN_EMAIL=you@example.com SUPERADMIN_PASSWORD='...' SUPERADMIN_NAME="Platform Owner" \
 *     DATABASE_URL='postgresql://...' npx tsx scripts/bootstrap-superadmin.ts
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient, Role } from "../src/generated/prisma/client";

const email = process.env.SUPERADMIN_EMAIL;
const password = process.env.SUPERADMIN_PASSWORD;
const name = process.env.SUPERADMIN_NAME ?? "Platform Owner";

if (!email || !password) {
  console.error("Set SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD (and optionally SUPERADMIN_NAME).");
  process.exit(1);
}
if (password.length < 10) {
  console.warn(`Warning: this password is below the app's production minimum (10 chars). It will sign in, but won't pass Better Auth's own policy if re-entered at a password change/reset — mustChangePassword is set so this is meant to be temporary.`);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

async function main() {
  const passwordHash = await hashPassword(password!);

  // This email may already belong to some other row (e.g. a deleted Lawyer record from
  // earlier testing — never hard-deleted, per CLAUDE.md) — never a silent no-op upsert.
  const byEmail = await db.user.findUnique({ where: { email } });
  // Otherwise, there's only ever meant to be one platform Superadmin; if one already exists
  // under a different (placeholder/dev-seed) email, rename that row instead of creating a second one.
  const byRole = !byEmail ? await db.user.findFirst({ where: { role: Role.SUPERADMIN } }) : null;

  let user;
  if (byEmail) {
    user = await db.user.update({
      where: { id: byEmail.id },
      data: { role: Role.SUPERADMIN, organizationId: null, deletedAt: null, isActive: true, emailVerified: true, mustChangePassword: true },
    });
    if (byEmail.role !== Role.SUPERADMIN || byEmail.deletedAt) {
      console.log(`Promoted existing ${byEmail.role} record (${byEmail.name}, was ${byEmail.deletedAt ? "deleted" : "active"}) to Superadmin.`);
    }
  } else if (byRole) {
    user = await db.user.update({ where: { id: byRole.id }, data: { email: email!, name, emailVerified: true, mustChangePassword: true } });
    console.log(`Renamed existing Superadmin from ${byRole.email} to ${user.email}.`);
  } else {
    user = await db.user.create({ data: { email: email!, name, role: Role.SUPERADMIN, organizationId: null, emailVerified: true, mustChangePassword: true } });
  }
  await db.session.deleteMany({ where: { userId: user.id } });

  const existingAccount = await db.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { id: true } });
  await db.account.upsert({
    where: { id: existingAccount?.id ?? "missing" },
    update: { password: passwordHash },
    create: { userId: user.id, providerId: "credential", accountId: user.id, password: passwordHash },
  });

  console.log(`Superadmin ready: ${user.email} (id ${user.id}). mustChangePassword=true — they'll be forced to set a new password on first sign-in once REQUIRE_PASSWORD_CHANGE is true, and can always use "Forgot password" to get a reset link.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
