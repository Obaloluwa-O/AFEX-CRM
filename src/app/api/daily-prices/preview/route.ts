import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";

export async function GET() {
  try {
    const ctx = await requireRole("admin");

    const { data: latestRow } = await ctx.supabase
      .from("daily_prices")
      .select("price_date")
      .eq("account_id", ctx.accountId)
      .order("price_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    let messageText = "";
    let pricesCount = 0;
    const priceDate: string | null = latestRow?.price_date ?? null;

    if (priceDate) {
      const { data: prices } = await ctx.supabase
        .from("daily_prices")
        .select("commodity, price")
        .eq("account_id", ctx.accountId)
        .eq("price_date", priceDate)
        .order("commodity", { ascending: true });

      if (prices && prices.length > 0) {
        pricesCount = prices.length;
        const lines = prices.map(
          (p: { commodity: string; price: number }) =>
            `• ${p.commodity}: ₦${Number(p.price).toLocaleString()}`,
        );
        messageText = `*Daily Prices Per KG (${priceDate})*\n${lines.join("\n")}`;
      }
    }

    const { data: config } = await ctx.supabase
      .from("daily_prices_config")
      .select("entity_ids, tag_ids, contact_ids, opt_in_tag_id, closed_window_mode")
      .eq("account_id", ctx.accountId)
      .maybeSingle();

    const targetIds = new Set<string>(config?.contact_ids ?? []);

    if (config?.entity_ids?.length) {
      const { data: ec } = await ctx.supabase
        .from("contacts")
        .select("id")
        .eq("account_id", ctx.accountId)
        .in("entity_id", config.entity_ids);
      for (const c of ec ?? []) targetIds.add(c.id);
    }

    if (config?.tag_ids?.length) {
      const { data: tc } = await ctx.supabase
        .from("contact_tags")
        .select("contact_id")
        .in("tag_id", config.tag_ids);
      for (const t of tc ?? []) targetIds.add(t.contact_id);
    }

    if (config?.opt_in_tag_id && targetIds.size > 0) {
      const { data: optInRows } = await ctx.supabase
        .from("contact_tags")
        .select("contact_id")
        .eq("tag_id", config.opt_in_tag_id)
        .in("contact_id", [...targetIds]);
      const allowed = new Set((optInRows ?? []).map((r) => r.contact_id));
      for (const id of [...targetIds]) {
        if (!allowed.has(id)) targetIds.delete(id);
      }
    }

    let openWindowCount = 0;
    let closedWindowCount = 0;

    if (targetIds.size > 0) {
      const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: convs } = await ctx.supabase
        .from("conversations")
        .select("contact_id, last_inbound_at")
        .eq("account_id", ctx.accountId)
        .in("contact_id", [...targetIds]);

      const openSet = new Set<string>();
      for (const c of convs ?? []) {
        if (c.last_inbound_at && new Date(c.last_inbound_at).toISOString() > cutoffIso) {
          openSet.add(c.contact_id);
        }
      }
      openWindowCount = openSet.size;
      closedWindowCount = Math.max(0, targetIds.size - openWindowCount);
    }

    let alreadySentForDate = false;
    if (priceDate) {
      const { data: prevRun } = await ctx.supabase
        .from("daily_prices_runs")
        .select("id")
        .eq("account_id", ctx.accountId)
        .eq("price_date", priceDate)
        .in("status", ["success", "partial"])
        .limit(1)
        .maybeSingle();
      alreadySentForDate = Boolean(prevRun);
    }

    const estimatedCost =
      config?.closed_window_mode === "template"
        ? Number((closedWindowCount * 0.05).toFixed(2))
        : 0;

    return NextResponse.json({
      price_date: priceDate,
      prices_count: pricesCount,
      preview_text: messageText,
      total_recipients: targetIds.size,
      open_window_count: openWindowCount,
      closed_window_count: closedWindowCount,
      estimated_cost_usd: estimatedCost,
      already_sent_for_date: alreadySentForDate,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
