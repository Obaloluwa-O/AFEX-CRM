import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { sendMessageToConversation } from "@/lib/whatsapp/send-message";

export async function POST(request: Request) {
  try {
    const secret =
      process.env.DAILY_PRICES_INGEST_SECRET || process.env.CRON_SECRET;
    const authHeader = request.headers.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const isSecretAuth = Boolean(secret && token === secret);

    let accountId: string | undefined;
    let senderId: string | null = null;
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    if (isSecretAuth) {
      const { data: firstAccount } = await supabase
        .from("accounts")
        .select("id")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      accountId = firstAccount?.id;
    } else {
      const ctx = await requireRole("admin");
      accountId = ctx.accountId;
      senderId = ctx.userId;
    }

    if (!accountId) {
      return NextResponse.json({ error: "No account found" }, { status: 400 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      contact_ids?: string[];
      entity_ids?: string[];
      price_date?: string;
    };

    const contactIds = Array.isArray(body.contact_ids) ? body.contact_ids : [];
    const entityIds = Array.isArray(body.entity_ids) ? body.entity_ids : [];

    if (contactIds.length === 0 && entityIds.length === 0) {
      return NextResponse.json(
        { error: "Provide at least one contact_id or entity_id" },
        { status: 400 },
      );
    }

    // 1. Load latest daily prices
    let targetDate = body.price_date;
    if (!targetDate) {
      const { data: latestRow } = await supabase
        .from("daily_prices")
        .select("price_date")
        .eq("account_id", accountId)
        .order("price_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      targetDate = latestRow?.price_date;
    }

    if (!targetDate) {
      return NextResponse.json(
        { error: "No daily prices available yet" },
        { status: 404 },
      );
    }

    const { data: prices } = await supabase
      .from("daily_prices")
      .select("commodity, price")
      .eq("account_id", accountId)
      .eq("price_date", targetDate)
      .order("commodity", { ascending: true });

    if (!prices || prices.length === 0) {
      return NextResponse.json(
        { error: "No prices found for date" },
        { status: 404 },
      );
    }

    const lines = prices.map(
      (p: { commodity: string; price: number }) =>
        `• ${p.commodity}: ₦${Number(p.price).toLocaleString()}`,
    );
    const messageText = `*Daily Prices Per KG (${targetDate})*\n${lines.join("\n")}`;

    // 2. Resolve target contacts
    const targetContactIds = new Set<string>(contactIds);
    if (entityIds.length > 0) {
      const { data: entityContacts } = await supabase
        .from("contacts")
        .select("id")
        .eq("account_id", accountId)
        .in("entity_id", entityIds);
      for (const c of entityContacts ?? []) {
        targetContactIds.add(c.id);
      }
    }

    if (targetContactIds.size === 0) {
      return NextResponse.json({
        ok: true,
        price_date: targetDate,
        sent: 0,
        skipped_closed_window: 0,
      });
    }

    // 3. Find conversations with an open 24h customer-service window
    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: conversations } = await supabase
      .from("conversations")
      .select("id, contact_id, last_inbound_at")
      .eq("account_id", accountId)
      .in("contact_id", [...targetContactIds]);

    let sent = 0;
    let skippedClosedWindow = 0;

    for (const conv of conversations ?? []) {
      const isOpen =
        conv.last_inbound_at &&
        new Date(conv.last_inbound_at).toISOString() > cutoffIso;
      if (!isOpen) {
        skippedClosedWindow++;
        continue;
      }

      try {
        await sendMessageToConversation(supabase, accountId, {
          conversationId: conv.id,
          messageType: "text",
          contentText: messageText,
          senderId: senderId ?? undefined,
        });
        sent++;
      } catch (err) {
        console.error(
          `[POST /api/daily-prices/send] failed for conv ${conv.id}:`,
          err,
        );
      }
    }

    return NextResponse.json({
      ok: true,
      price_date: targetDate,
      sent,
      skipped_closed_window: skippedClosedWindow,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
