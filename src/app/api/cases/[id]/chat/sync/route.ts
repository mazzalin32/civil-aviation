import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { canAccessMatter, canAccessMatterChat } from "@/lib/authz";
import { loadCaseChangesSince, parseSince } from "@/lib/chat/sync";

export const dynamic = "force-dynamic";

/** What changed in one case's discussion since `?since=` — only for people who can open that chat. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: matterId } = await params;
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  if (!(await canAccessMatter(user, matterId))) return new NextResponse("Not found", { status: 404 });
  if (!(await canAccessMatterChat(user.id, user.role, matterId))) return new NextResponse("Forbidden", { status: 403 });

  const result = await loadCaseChangesSince(matterId, parseSince(request.nextUrl.searchParams.get("since")));
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
