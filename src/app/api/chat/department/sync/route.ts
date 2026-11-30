import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { loadDepartmentChangesSince, parseSince } from "@/lib/chat/sync";

export const dynamic = "force-dynamic";

/** What changed in the department channel since `?since=` — only for staff of the same organisation. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  if (!user.organizationId || (user.role !== "ADMIN" && user.role !== "LAWYER")) return new NextResponse("Forbidden", { status: 403 });

  const result = await loadDepartmentChangesSince(user.organizationId, parseSince(request.nextUrl.searchParams.get("since")));
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
