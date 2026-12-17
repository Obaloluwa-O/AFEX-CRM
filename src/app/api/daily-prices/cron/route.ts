import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendMessageToConversation } from "@/lib/whatsapp/send-message";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization") ?? "";
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  const now = new Date();
  const lagosParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayStr = lagosParts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const currentDay = weekdayMap[dayStr] ?? 1;
  const hh = lagosParts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = lagosParts.find((p) => p.type === "minute")?.value ?? "00";
  const currentHHMM = `${hh}:${mm}`;

  const { data: configs } = await supabase
    .from("daily_prices_config")
    .select("*")
    .eq("schedule_enabled", true)
    .eq("paused", false);

  const results: Array<{ account_id: string; status: string }> = [];

  const todayLagos = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  for (const cfg of configs ?? []) {
    if (!cfg.schedule_days?.includes(currentDay)) continue;
    if (currentHHMM < cfg.schedule_time || currentHHMM > cfg.cutoff_time) {
      continue;
    }

    // Run once per schedule: skip if already ran today after the last config update
    const { data: alreadyRan } = await supabase
      .from("daily_prices_runs")
      .select("id")
      .eq("account_id", cfg.account_id)
      .eq("run_date", todayLagos)
      .gte("created_at", cfg.updated_at)
      .in("status", ["success", "partial"])
      .limit(1)
      .maybeSingle();

    if (alreadyRan) {
      results.push({ account_id: cfg.account_id, status: "already_ran" });
      continue;
    }

    // Fetch latest email from Gmail if connected
    if (
      cfg.gmail_refresh_token &&
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET
    ) {
      try {
        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: process.env.GOOGLE_CLIENT_ID,
            client_secret: process.env.GOOGLE_CLIENT_SECRET,
            refresh_token: cfg.gmail_refresh_token,
            grant_type: "refresh_token",
          }),
        });
        const tokenData = (await tokenRes.json().catch(() => ({}))) as {
          access_token?: string;
        };

        if (tokenData.access_token) {
          const qParts = [`subject:"${cfg.subject_keyword || "Daily Prices"}"`];
          if (cfg.sender_filter) qParts.push(`from:${cfg.sender_filter}`);
          const listRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=1&q=${encodeURIComponent(qParts.join(" "))}`,
            { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
          );
          const listData = (await listRes.json().catch(() => ({}))) as {
            messages?: Array<{ id: string }>;
          };
          const msgId = listData.messages?.[0]?.id;
          if (msgId) {
            const msgRes = await fetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgId}?format=full`,
              { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
            );
            const msgData = (await msgRes.json().catch(() => ({}))) as {
              payload?: { body?: { data?: string }; parts?: Array<{ body?: { data?: string } }> };
            };
            const rawB64 =
              msgData.payload?.body?.data ||
              msgData.payload?.parts?.[0]?.body?.data;
            if (rawB64) {
              const text = Buffer.from(
                rawB64.replace(/-/g, "+").replace(/_/g, "/"),
                "base64",
              ).toString("utf8");
              const parsed = JSON.parse(text.trim());
              if (Array.isArray(parsed) && parsed.length > 0) {
                const rows = parsed
                  .filter(
                    (i: Record<string, unknown>) =>
                      typeof i.Commodity === "string" &&
                      typeof i.Price === "number" &&
                      typeof i.Date === "string",
                  )
                  .map((i: Record<string, unknown>) => ({
                    account_id: cfg.account_id,
                    commodity: String(i.Commodity).trim(),
                    price: Number(i.Price),
                    price_date: String(i.Date).trim(),
                  }));
                if (rows.length > 0) {
                  await supabase
                    .from("daily_prices")
                    .upsert(rows, {
                      onConflict: "account_id,price_date,commodity",
                    });
                }
              }
            }
          }
        }
      } catch (err) {
        console.error("[daily-prices cron] gmail fetch error:", err);
      }
    }

    // Send latest prices
    const { data: latestRow } = await supabase
      .from("daily_prices")
      .select("price_date")
      .eq("account_id", cfg.account_id)
      .order("price_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestRow?.price_date) {
      results.push({ account_id: cfg.account_id, status: "no_prices" });
      continue;
    }

    const { data: prices } = await supabase
      .from("daily_prices")
      .select("commodity, price")
      .eq("account_id", cfg.account_id)
      .eq("price_date", latestRow.price_date)
      .order("commodity", { ascending: true });

    if (!prices || prices.length === 0) continue;

    const lines = prices.map(
      (p: { commodity: string; price: number }) =>
        `• ${p.commodity}: ₦${Number(p.price).toLocaleString()}`,
    );
    const messageText = `*Daily Prices Per KG (${latestRow.price_date})*\n${lines.join("\n")}`;

    const targetIds = new Set<string>(cfg.contact_ids ?? []);
    if (cfg.entity_ids?.length) {
      const { data: ec } = await supabase
        .from("contacts")
        .select("id")
        .eq("account_id", cfg.account_id)
        .in("entity_id", cfg.entity_ids);
      for (const c of ec ?? []) targetIds.add(c.id);
    }

    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: convs } =
      targetIds.size > 0
        ? await supabase
            .from("conversations")
            .select("id, contact_id, last_inbound_at")
            .eq("account_id", cfg.account_id)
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
        await sendMessageToConversation(supabase, cfg.account_id, {
          conversationId: conv.id,
          messageType: "text",
          contentText: messageText,
        });
        sent++;
      } catch {
        failedIds.push(conv.contact_id);
      }
    }

    const status =
      failedIds.length === 0 ? "success" : sent > 0 ? "partial" : "failed";

    await supabase.from("daily_prices_runs").insert({
      account_id: cfg.account_id,
      price_date: latestRow.price_date,
      prices_count: prices.length,
      sent_count: sent,
      skipped_count: skipped,
      failed_count: failedIds.length,
      status,
      failed_contact_ids: failedIds,
    });

    results.push({ account_id: cfg.account_id, status });
  }

  return NextResponse.json({ ok: true, results });
}
