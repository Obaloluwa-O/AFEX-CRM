import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

interface PriceRowInput {
  Commodity?: unknown;
  Price?: unknown;
  Date?: unknown;
}

export async function POST(request: Request) {
  const secret =
    process.env.DAILY_PRICES_INGEST_SECRET || process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  if (!secret || token !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  if (!rawBody) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Support either a direct JSON array or { account_id?, body: "<json>" }
  let items: unknown = rawBody;
  let accountId: string | undefined;

  if (!Array.isArray(rawBody) && typeof rawBody === "object") {
    const obj = rawBody as { account_id?: unknown; body?: unknown };
    if (typeof obj.account_id === "string") {
      accountId = obj.account_id;
    }
    if (typeof obj.body === "string") {
      try {
        items = JSON.parse(obj.body);
      } catch {
        return NextResponse.json(
          { error: "body field is not valid JSON" },
          { status: 400 },
        );
      }
    } else if (Array.isArray(obj.body)) {
      items = obj.body;
    }
  }

  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json(
      { error: "Expected a non-empty JSON array of prices" },
      { status: 400 },
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  if (!accountId) {
    const { data: firstAccount } = await supabase
      .from("accounts")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    accountId = firstAccount?.id;
  }

  if (!accountId) {
    return NextResponse.json({ error: "No account found" }, { status: 400 });
  }

  const rows = (items as PriceRowInput[])
    .filter(
      (item) =>
        typeof item.Commodity === "string" &&
        typeof item.Price === "number" &&
        typeof item.Date === "string",
    )
    .map((item) => ({
      account_id: accountId as string,
      commodity: (item.Commodity as string).trim(),
      price: item.Price as number,
      price_date: (item.Date as string).trim(),
    }));

  if (rows.length === 0) {
    return NextResponse.json(
      { error: "No valid { Commodity, Price, Date } items found" },
      { status: 400 },
    );
  }

  const { error } = await supabase
    .from("daily_prices")
    .upsert(rows, { onConflict: "account_id,price_date,commodity" });

  if (error) {
    console.error("[POST /api/daily-prices/ingest] upsert error:", error);
    return NextResponse.json(
      { error: "Failed to save daily prices" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    count: rows.length,
    price_date: rows[0].price_date,
  });
}
