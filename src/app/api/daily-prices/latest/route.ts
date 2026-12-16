import { NextResponse } from "next/server";
import { getCurrentAccount, toErrorResponse } from "@/lib/auth/account";

export async function GET() {
  try {
    const ctx = await getCurrentAccount();

    const { data: latestRow } = await ctx.supabase
      .from("daily_prices")
      .select("price_date")
      .eq("account_id", ctx.accountId)
      .order("price_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestRow) {
      return NextResponse.json({ price_date: null, prices: [] });
    }

    const { data: prices, error } = await ctx.supabase
      .from("daily_prices")
      .select("commodity, price, price_date, received_at")
      .eq("account_id", ctx.accountId)
      .eq("price_date", latestRow.price_date)
      .order("commodity", { ascending: true });

    if (error) {
      console.error("[GET /api/daily-prices/latest] fetch error:", error);
      return NextResponse.json(
        { error: "Failed to load latest prices" },
        { status: 500 },
      );
    }

    return NextResponse.json({
      price_date: latestRow.price_date,
      prices: prices ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
