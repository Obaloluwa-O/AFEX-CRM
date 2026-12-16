import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { sendMessageToConversation } from "@/lib/whatsapp/send-message";

export async function POST(request: Request) {
  try {
    const ctx = await requireRole("admin");
    const body = (await request.json().catch(() => ({}))) as {
      test_contact_id?: string;
      confirm_resend?: boolean;
      retry_run_id?: string;
    };

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    const { data: latestRow } = await supabase
      .from("daily_prices")
      .select("price_date")
      .eq("account_id", ctx.accountId)
      .order("price_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestRow?.price_date) {
      return NextResponse.json(
        { error: "No daily prices ingested yet" },
        { status: 404 },
      );
    }

    const priceDate: string = latestRow.price_date;
    const { data: prices } = await supabase
      .from("daily_prices")
      .select("commodity, price")
      .eq("account_id", ctx.accountId)
      .eq("price_date", priceDate)
      .order("commodity", { ascending: true });

    if (!prices || prices.length === 0) {
      return NextResponse.json(
        { error: "No prices found for latest date" },
        { status: 404 },
      );
    }

    const lines = prices.map(
      (p: { commodity: string; price: number }) =>
        `• ${p.commodity}: ${Number(p.price).toLocaleString()}`,
    );
    const messageText = `*Daily Prices (${priceDate})*\n${lines.join("\n")}`;

    // Test send to a single contact
    if (body.test_contact_id) {
      const { data: conv } = await supabase
        .from("conversations")
        .select("id")
        .eq("account_id", ctx.accountId)
        .eq("contact_id", body.test_contact_id)
        .limit(1)
        .maybeSingle();

      if (!conv) {
        return NextResponse.json(
          { error: "No conversation found for test contact" },
          { status: 404 },
        );
      }

      await sendMessageToConversation(supabase, ctx.accountId, {
        conversationId: conv.id,
        messageType: "text",
        contentText: `[TEST]\n${messageText}`,
        senderId: ctx.userId,
      });

      return NextResponse.json({ ok: true, test: true });
    }

    const { data: config } = await supabase
      .from("daily_prices_config")
      .select("*")
      .eq("account_id", ctx.accountId)
      .maybeSingle();

    if (config?.paused) {
      return NextResponse.json(
        { error: "Daily Prices sending is paused" },
        { status: 400 },
      );
    }

    // Duplicate-date guard unless Admin confirms resend or retrying failed
    if (!body.confirm_resend && !body.retry_run_id) {
      const { data: prevRun } = await supabase
        .from("daily_prices_runs")
        .select("id")
        .eq("account_id", ctx.accountId)
        .eq("price_date", priceDate)
        .in("status", ["success", "partial"])
        .limit(1)
        .maybeSingle();

      if (prevRun) {
        return NextResponse.json(
          {
            error: `Prices for ${priceDate} were already sent. Confirm resend to send again.`,
            requires_confirm: true,
          },
          { status: 409 },
        );
      }
    }

    const targetIds = new Set<string>();
    if (body.retry_run_id) {
      const { data: run } = await supabase
        .from("daily_prices_runs")
        .select("failed_contact_ids")
        .eq("id", body.retry_run_id)
        .eq("account_id", ctx.accountId)
        .maybeSingle();
      for (const id of run?.failed_contact_ids ?? []) targetIds.add(id);
    } else {
      for (const id of config?.contact_ids ?? []) targetIds.add(id);
      if (config?.entity_ids?.length) {
        const { data: ec } = await supabase
          .from("contacts")
          .select("id")
          .eq("account_id", ctx.accountId)
          .in("entity_id", config.entity_ids);
        for (const c of ec ?? []) targetIds.add(c.id);
      }
      if (config?.tag_ids?.length) {
        const { data: tc } = await supabase
          .from("contact_tags")
          .select("contact_id")
          .in("tag_id", config.tag_ids);
        for (const t of tc ?? []) targetIds.add(t.contact_id);
      }
      if (config?.opt_in_tag_id && targetIds.size > 0) {
        const { data: optInRows } = await supabase
          .from("contact_tags")
          .select("contact_id")
          .eq("tag_id", config.opt_in_tag_id)
          .in("contact_id", [...targetIds]);
        const allowed = new Set((optInRows ?? []).map((r) => r.contact_id));
        for (const id of [...targetIds]) {
          if (!allowed.has(id)) targetIds.delete(id);
        }
      }
    }

    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: convs } =
      targetIds.size > 0
        ? await supabase
            .from("conversations")
            .select("id, contact_id, last_inbound_at")
            .eq("account_id", ctx.accountId)
            .in("contact_id", [...targetIds])
        : { data: [] };

    let sent = 0;
    let skipped = 0;
    const failedIds: string[] = [];

    for (const conv of convs ?? []) {
      const isOpen =
        conv.last_inbound_at &&
        new Date(conv.last_inbound_at).toISOString() > cutoffIso;
      if (!isOpen) {
        skipped++;
        continue;
      }
      try {
        await sendMessageToConversation(supabase, ctx.accountId, {
          conversationId: conv.id,
          messageType: "text",
          contentText: messageText,
          senderId: ctx.userId,
        });
        sent++;
      } catch {
        failedIds.push(conv.contact_id);
      }
    }

    const status =
      failedIds.length === 0 ? "success" : sent > 0 ? "partial" : "failed";

    await supabase.from("daily_prices_runs").insert({
      account_id: ctx.accountId,
      price_date: priceDate,
      prices_count: prices.length,
      sent_count: sent,
      skipped_count: skipped,
      failed_count: failedIds.length,
      status,
      failed_contact_ids: failedIds,
    });

    return NextResponse.json({
      ok: true,
      price_date: priceDate,
      sent,
      skipped,
      failed: failedIds.length,
      status,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
