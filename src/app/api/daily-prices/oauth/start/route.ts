import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";

export async function GET() {
  try {
    const ctx = await requireRole("admin");

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL || "https://afex-crm-1945.vercel.app";

    if (!clientId) {
      return NextResponse.json(
        { error: "GOOGLE_CLIENT_ID is not configured" },
        { status: 500 },
      );
    }

    const redirectUri = `${siteUrl.replace(/\/$/, "")}/api/daily-prices/oauth/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope:
        "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email",
      access_type: "offline",
      prompt: "consent",
      state: ctx.accountId,
    });

    return NextResponse.redirect(
      `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
