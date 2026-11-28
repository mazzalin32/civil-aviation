import "server-only";
import { notFound, redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { env } from "./env";
import { orgId } from "./org";
import { getCurrentUser, type CurrentUser, type Role } from "./session";

/**
 * The two onboarding gates every signed-in session must clear before reaching case data:
 * a forced password change, then mandatory 2FA (both switchable off while testing via env).
 * Enforced here and in the app layout — not in the proxy — so the proxy can stay a cheap
 * cookie check and the user is loaded only once per request.
 */
export function assertOnboarded(user: CurrentUser) {
  if (env.REQUIRE_PASSWORD_CHANGE && user.mustChangePassword) redirect("/change-password");
  if (env.REQUIRE_2FA && !user.mustChangePassword && !user.twoFactorEnabled) redirect("/2fa/setup");
}

/**
 * The single role gate for pages and mutations (CLAUDE.md conventions). Proxy already
 * keeps a signed-out or not-yet-onboarded user out of every gated route, so reaching
 * here with the wrong role means "wrong page for this role", not "not logged in".
 */
export async function requireRole(...roles: Role[]) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  assertOnboarded(user);
  if (roles.length > 0 && !roles.includes(user.role)) redirect("/forbidden");
  return user;
}

type Viewer = Pick<CurrentUser, "id" | "role" | "organizationId">;

/**
 * The matters a user may see at all — the one rule every list, search, count and page uses.
 * Everyone reads every matter in their own organisation (never another's), except a **Highly
 * Confidential** one, which only the Admin and the lawyers assigned to it can see (spec §9:
 * "hidden from search for non-assigned users"). Combine with other conditions via AND, never by
 * spreading an `OR` over it.
 */
export function visibleMattersWhere(user: Viewer): Prisma.MatterWhereInput {
  const base: Prisma.MatterWhereInput = { deletedAt: null, organizationId: orgId(user.organizationId) };
  if (user.role === "ADMIN") return base;
  return {
    ...base,
    AND: [{ OR: [{ confidentiality: { not: "HIGHLY_CONFIDENTIAL" } }, { assignments: { some: { userId: user.id, removedAt: null } } }] }],
  };
}

/** Whether this user may open this matter (same rule as visibleMattersWhere). */
export async function canAccessMatter(user: Viewer, matterId: string) {
  const count = await db.matter.count({ where: { AND: [{ id: matterId }, visibleMattersWhere(user)] } });
  return count > 0;
}

/**
 * Case chat discussions are strictly scoped per case: only users explicitly assigned
 * to the case (or Admins) can read messages, stream SSE updates, post, or download attachments.
 */
export async function canAccessMatterChat(userId: string, role: Role, matterId: string) {
  if (role === "ADMIN") return true;
  const assignment = await db.matterAssignment.findFirst({
    where: { matterId, userId, removedAt: null },
    select: { id: true },
  });
  return Boolean(assignment);
}

export async function requireMatterChatAccess(matterId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  assertOnboarded(user);
  await assertMatterInOwnOrg(user, matterId);
  const allowed = await canAccessMatterChat(user.id, user.role, matterId);
  if (!allowed) redirect("/forbidden");
  return user;
}

async function matterAssignmentRole(userId: string, matterId: string) {
  const assignment = await db.matterAssignment.findFirst({ where: { matterId, userId, removedAt: null } });
  return assignment?.role ?? null;
}

/** Admin, or the matter's Lead/Support lawyer — gates edits to case data (stage, parties,
 *  summary, notes, closure). Everyone else gets read-only + can still upload documents
 *  and post in the case discussion (see canUploadDocument). */
export async function canEditMatter(userId: string, role: Role, matterId: string) {
  if (role === "ADMIN") return true;
  const assignmentRole = await matterAssignmentRole(userId, matterId);
  return assignmentRole === "LEAD" || assignmentRole === "SUPPORT";
}

/** Only the matter's Lead (or Admin) can assign tasks to other people on it. */
export async function canAssignTasks(userId: string, role: Role, matterId: string) {
  if (role === "ADMIN") return true;
  return (await matterAssignmentRole(userId, matterId)) === "LEAD";
}

/** Any logged-in user may upload a supporting document to any matter, regardless of assignment. */
export function canUploadDocument(_userId: string, _role: Role, _matterId: string) {
  return true;
}

/** A matter from another organisation — or a Highly Confidential one this user isn't on — must
 *  404, not just redirect: it shouldn't even be confirmed to exist. Superadmin (organizationId
 *  null) never has a matching organisation, so this also keeps Superadmin out of every
 *  organisation's matters. */
async function assertMatterInOwnOrg(user: CurrentUser, matterId: string) {
  if (!(await canAccessMatter(user, matterId))) notFound();
}

/** The matter-page equivalent of requireRole() — view access is org-wide *within* the
 *  signed-in user's own organisation (never another one's). */
export async function requireMatterAccess(matterId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  assertOnboarded(user);
  await assertMatterInOwnOrg(user, matterId);
  return user;
}

/** Gate for mutations that change case data itself — Admin or the matter's Lead/Support. */
export async function requireMatterEdit(matterId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  assertOnboarded(user);
  await assertMatterInOwnOrg(user, matterId);
  const allowed = await canEditMatter(user.id, user.role, matterId);
  if (!allowed) redirect("/forbidden");
  return user;
}

/** Gate for assigning/reassigning tasks — Admin or the matter's Lead only. */
export async function requireTaskAssign(matterId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  assertOnboarded(user);
  await assertMatterInOwnOrg(user, matterId);
  const allowed = await canAssignTasks(user.id, user.role, matterId);
  if (!allowed) redirect("/forbidden");
  return user;
}

async function contractAssignmentRole(userId: string, contractId: string) {
  const assignment = await db.contractAssignment.findFirst({ where: { contractId, userId, removedAt: null } });
  return assignment?.role ?? null;
}

/** Same cross-organisation check as matters, for contracts. */
async function assertContractInOwnOrg(user: CurrentUser, contractId: string) {
  const contract = await db.contract.findUnique({ where: { id: contractId }, select: { organizationId: true } });
  if (!contract || contract.organizationId !== user.organizationId) notFound();
}

/** Contracts are org-wide readable, same as Matters — within the signed-in user's own organisation. */
export async function requireContractAccess(contractId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  assertOnboarded(user);
  await assertContractInOwnOrg(user, contractId);
  return user;
}

/** Admin, or the contract's Lead/Support lawyer — gates edits to contract data and team. */
export async function canEditContract(userId: string, role: Role, contractId: string) {
  if (role === "ADMIN") return true;
  const assignmentRole = await contractAssignmentRole(userId, contractId);
  return assignmentRole === "LEAD" || assignmentRole === "SUPPORT";
}

export async function requireContractEdit(contractId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  assertOnboarded(user);
  await assertContractInOwnOrg(user, contractId);
  const allowed = await canEditContract(user.id, user.role, contractId);
  if (!allowed) redirect("/forbidden");
  return user;
}
