"use server";

import { z } from "zod";
import { db } from "./db";
import { getCurrentUser } from "./session";
import { visibleMattersWhere } from "./authz";
import { orgId } from "./org";

export type SearchHit = { kind: "case" | "contract" | "document"; id: string; href: string; title: string; meta: string };

const querySchema = z.string().trim().min(2).max(100);

/**
 * The top bar's Ctrl K / ⌘K search: cases (title, reference, court no., ECCMIS no., parties),
 * contracts (title, reference, counterparty) and documents (name). Read-only, and it only ever
 * returns what the same person could already open — Highly Confidential cases they aren't on
 * never appear (spec §9).
 */
export async function quickSearch(raw: unknown): Promise<SearchHit[]> {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) return [];
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) return [];
  const q = parsed.data;
  const like = { contains: q, mode: "insensitive" as const };
  const visible = visibleMattersWhere(user);

  const [matters, contracts, documents] = await Promise.all([
    db.matter.findMany({
      where: {
        AND: [
          visible,
          { OR: [{ title: like }, { reference: like }, { courtCaseNo: like }, { eccmisNo: like }, { parties: { some: { name: like } } }] },
        ],
      },
      select: { id: true, title: true, reference: true, courtCaseNo: true },
      orderBy: { lastActivityAt: "desc" },
      take: 6,
    }),
    db.contract.findMany({
      where: {
        deletedAt: null,
        organizationId: orgId(user.organizationId),
        OR: [{ title: like }, { reference: like }, { counterpartyName: like }],
      },
      select: { id: true, title: true, reference: true, counterpartyName: true },
      orderBy: { lastActivityAt: "desc" },
      take: 4,
    }),
    db.document.findMany({
      where: { deletedAt: null, name: like, matter: visible },
      select: { id: true, name: true, matterId: true, matter: { select: { reference: true } } },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
  ]);

  return [
    ...matters.map((m) => ({ kind: "case" as const, id: m.id, href: `/cases/${m.id}`, title: m.title, meta: [m.reference, m.courtCaseNo].filter(Boolean).join(" · ") })),
    ...contracts.map((c) => ({ kind: "contract" as const, id: c.id, href: `/contracts/${c.id}`, title: c.title, meta: `${c.reference} · ${c.counterpartyName}` })),
    ...documents.map((d) => ({ kind: "document" as const, id: d.id, href: `/cases/${d.matterId}?tab=documents`, title: d.name, meta: d.matter.reference })),
  ];
}
