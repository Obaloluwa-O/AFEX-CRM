import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";

export async function GET() {
  try {
    const ctx = await requireRole("admin");

    const [{ data: config }, { data: runs }] = await Promise.all([
      ctx.supabase
        .from("daily_prices_config")
        .select(
          "account_id, gmail_email, gmail_connected_at, subject_keyword, sender_filter, schedule_enabled, schedule_days, schedule_time, cutoff_time, retry_interval_minutes, entity_ids, tag_ids, contact_ids, opt_in_tag_id, closed_window_mode, template_id, paused, updated_at",
        )
        .eq("account_id", ctx.accountId)
        .maybeSingle(),
      ctx.supabase
        .from("daily_prices_runs")
        .select(
          "id, run_date, price_date, prices_count, sent_count, skipped_count, failed_count, status, failed_contact_ids, error_message, created_at",
        )
        .eq("account_id", ctx.accountId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    return NextResponse.json({
      config: config ?? {
        account_id: ctx.accountId,
        gmail_email: null,
        gmail_connected_at: null,
        subject_keyword: "Daily Prices",
        sender_filter: "",
        schedule_enabled: false,
        schedule_days: [1, 2, 3, 4, 5],
        schedule_time: "10:05",
        cutoff_time: "11:00",
        retry_interval_minutes: 10,
        entity_ids: [],
        tag_ids: [],
        contact_ids: [],
        opt_in_tag_id: null,
        closed_window_mode: "skip",
        template_id: null,
        paused: false,
      },
      runs: runs ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole("admin");
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    if (!body) {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const allowedFields = [
      "subject_keyword",
      "sender_filter",
      "schedule_enabled",
      "schedule_days",
      "schedule_time",
      "cutoff_time",
      "retry_interval_minutes",
      "entity_ids",
      "tag_ids",
      "contact_ids",
      "opt_in_tag_id",
      "closed_window_mode",
      "template_id",
      "paused",
    ] as const;

    const patch: Record<string, unknown> = {
      account_id: ctx.accountId,
      updated_at: new Date().toISOString(),
    };
    for (const key of allowedFields) {
      if (key in body) {
        patch[key] = body[key];
      }
    }

    const { error } = await ctx.supabase
      .from("daily_prices_config")
      .upsert(patch, { onConflict: "account_id" });

    if (error) {
      console.error("[PATCH /api/daily-prices/config] error:", error);
      return NextResponse.json(
        { error: "Failed to save configuration" },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE() {
  try {
    const ctx = await requireRole("admin");
    const { error } = await ctx.supabase
      .from("daily_prices_config")
      .update({
        gmail_email: null,
        gmail_refresh_token: null,
        gmail_connected_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("account_id", ctx.accountId);

    if (error) {
      return NextResponse.json(
        { error: "Failed to disconnect Gmail" },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
