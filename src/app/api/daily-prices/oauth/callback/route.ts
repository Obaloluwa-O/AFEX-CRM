import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";

export async function GET(request: Request) {
  try {
    const ctx = await requireRole("admin");
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL || "https://afex-crm-1945.vercel.app";
    const settingsUrl = `${siteUrl.replace(/\/$/, "")}/settings?tab=daily-prices`;

    if (!code) {
      return NextResponse.redirect(`${settingsUrl}&gmail=error`);
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return NextResponse.redirect(`${settingsUrl}&gmail=missing_env`);
    }

    const redirectUri = `${siteUrl.replace(/\/$/, "")}/api/daily-prices/oauth/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      return NextResponse.redirect(`${settingsUrl}&gmail=token_error`);
    }

    const userRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      },
    );
    const userData = (await userRes.json().catch(() => ({}))) as {
      email?: string;
    };

    await ctx.supabase.from("daily_prices_config").upsert(
      {
        account_id: ctx.accountId,
        gmail_email: userData.email ?? "Connected",
        ...(tokenData.refresh_token
          ? { gmail_refresh_token: tokenData.refresh_token }
          : {}),
        gmail_connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "account_id" },
    );

    return NextResponse.redirect(`${settingsUrl}&gmail=connected`);
  } catch (err) {
    return toErrorResponse(err);
  }
}
