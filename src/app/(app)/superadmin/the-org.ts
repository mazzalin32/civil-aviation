import "server-only";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";

/**
 * The multi-tenant scaffolding is real (Organization, createOrganization, /superadmin/[id])
 * but in practice this product runs for one organisation only (PROJECT_SPEC §4, revised
 * 2026-11-12) — so the read-only Superadmin views (People / Cases / Metrics) work against
 * "the" organisation directly instead of making Superadmin pick one first.
 */
export async function theOrganization() {
  const org = await db.organization.findFirst({ orderBy: { createdAt: "asc" } });
  if (!org) notFound();
  return org;
}
