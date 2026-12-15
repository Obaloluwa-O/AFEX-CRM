import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";

export async function GET() {
  try {
    const ctx = await requireRole("admin");

    const { data, error } = await ctx.supabase
      .from("member_permission_audit")
      .select("id, target_user_id, actor_user_id, action, details, created_at")
      .eq("account_id", ctx.accountId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      console.error("[GET /api/account/members/audit] fetch error:", error);
      return NextResponse.json(
        { error: "Failed to load audit log" },
        { status: 500 },
      );
    }

    return NextResponse.json({ entries: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}
