// ============================================================
// /api/account/members/[userId]
//
//   PATCH  — change a member's role.   Admin+.
//   DELETE — remove a member.          Admin+.
//
// Both delegate to SECURITY DEFINER RPCs from migration 018:
//   - set_member_role(p_user_id, p_new_role)
//   - remove_account_member(p_user_id)
//
// The RPCs do the *real* authorisation work — caller must be
// admin+, target must be in caller's account, target can't be the
// owner, can't be self. The TS layer here only forwards the call
// and maps Postgres SQLSTATEs back to HTTP statuses.
// ============================================================

import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";

import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isAccountRole } from "@/lib/auth/roles";
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from "@/lib/rate-limit";
import { getT } from "@/lib/i18n/translate";

const t = getT("Api");

// Map known SQLSTATEs from the RPCs (see migration 018) onto HTTP
// statuses. The `error.code` field is the SQLSTATE; the `message`
// is the human-readable RAISE message we put in the migration.
function rpcErrorToResponse(err: PostgrestError): NextResponse {
  if (err.code === "42501") {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  if (err.code === "22023") {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  console.error("[members route] unexpected RPC error:", err);
  return NextResponse.json(
    { error: t('account.members.updateFailed') },
    { status: 500 },
  );
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  try {
    const ctx = await requireRole("admin");

    const limit = checkRateLimit(
      `admin:memberRole:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { userId } = await params;

    const body = (await request.json().catch(() => null)) as
      | { role?: unknown; entity_ids?: unknown }
      | null;
    const role = body?.role;
    const entityIdsRaw = body?.entity_ids;
    const hasEntityIds = entityIdsRaw !== undefined;
    const entityIds = Array.isArray(entityIdsRaw)
      ? entityIdsRaw.filter((id): id is string => typeof id === "string")
      : null;

    if (hasEntityIds && entityIds === null) {
      return NextResponse.json(
        { error: "entity_ids must be an array of strings" },
        { status: 400 },
      );
    }

    if (role !== undefined) {
      if (!isAccountRole(role)) {
        return NextResponse.json(
          { error: t('account.members.roleInvalid') },
          { status: 400 },
        );
      }

      // The RPC blocks promotion to / demotion from owner, but
      // surface the friendlier 400 before crossing the wire too.
      if (role === "owner") {
        return NextResponse.json(
          {
            error:
              t('account.members.useTransferOwnership'),
          },
          { status: 400 },
        );
      }

      // Read previous role for audit note
      const { data: prevProfile } = await ctx.supabase
        .from("profiles")
        .select("account_role")
        .eq("user_id", userId)
        .eq("account_id", ctx.accountId)
        .maybeSingle();

      const { error } = await ctx.supabase.rpc("set_member_role", {
        p_user_id: userId,
        p_new_role: role,
      });

      if (error) return rpcErrorToResponse(error);

      if (prevProfile && prevProfile.account_role !== role) {
        await ctx.supabase.from("member_permission_audit").insert({
          account_id: ctx.accountId,
          target_user_id: userId,
          actor_user_id: ctx.userId,
          action: "role_changed",
          details: {
            previous_role: prevProfile.account_role,
            new_role: role,
          },
        });
      }
    }

    if (hasEntityIds && entityIds !== null) {
      const { error: entityErr } = await ctx.supabase.rpc(
        "set_member_entity_access",
        {
          p_user_id: userId,
          p_entity_ids: entityIds,
        },
      );
      if (entityErr) return rpcErrorToResponse(entityErr);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  try {
    const ctx = await requireRole("admin");

    const limit = checkRateLimit(
      `admin:memberRemove:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { userId } = await params;

    const { data, error } = await ctx.supabase.rpc("remove_account_member", {
      p_user_id: userId,
    });

    if (error) return rpcErrorToResponse(error);

    return NextResponse.json({ ok: true, newPersonalAccountId: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
