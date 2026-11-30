import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getDepartmentMembers } from "@/lib/chat/department";
import { departmentThreadKey, loadPresence } from "@/lib/chat/presence";
import { loadDepartmentChangesSince, parseSince } from "@/lib/chat/sync";

export const dynamic = "force-dynamic";

/** What changed in the department channel since `?since=` (plus receipts and who is typing) — only for staff of the same organisation. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  if (!user.organizationId || (user.role !== "ADMIN" && user.role !== "LAWYER")) return new NextResponse("Forbidden", { status: 403 });

  const organizationId = user.organizationId;
  const [changes, participants] = await Promise.all([
    loadDepartmentChangesSince(organizationId, parseSince(request.nextUrl.searchParams.get("since")), { id: user.id, isAdmin: user.role === "ADMIN" }),
    getDepartmentMembers(organizationId),
  ]);
  const presence = await loadPresence({ threadKey: departmentThreadKey(organizationId), kind: "department", organizationId, viewerId: user.id, participants });
  return NextResponse.json({ ...changes, ...presence }, { headers: { "Cache-Control": "no-store" } });
}
