import { NextResponse } from "next/server";

import { getCurrentAccount, toErrorResponse } from "@/lib/auth/account";

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "you", "your", "are", "was",
  "were", "have", "has", "had", "not", "but", "can", "will", "just", "from",
  "they", "them", "their", "what", "when", "where", "which", "who", "how",
  "all", "any", "some", "more", "out", "about", "into", "than", "then", "now",
  "only", "also", "very", "much", "well", "yes", "yeah", "okay", "ok", "pls",
  "please", "thank", "thanks", "hello", "hey", "good", "morning", "afternoon",
  "evening", "sir", "madam", "dear", "want", "need", "know", "like", "get",
  "got", "let", "see", "one", "two", "its", "it's", "i'm", "you're", "we're",
  "don't", "can't", "won't", "didn't", "would", "could", "should", "there",
  "here", "been", "being", "does", "did", "doing", "still", "even", "back",
]);

export async function GET() {
  try {
    const ctx = await getCurrentAccount();

    const { data, error } = await ctx.supabase
      .from("messages")
      .select("content_text")
      .eq("sender_type", "contact")
      .not("content_text", "is", null)
      .order("created_at", { ascending: false })
      .limit(500);

    if (error) {
      console.error("[GET /api/dashboard/word-bubbles] fetch error:", error);
      return NextResponse.json(
        { error: "Failed to load word frequencies" },
        { status: 500 },
      );
    }

    const counts = new Map<string, number>();
    for (const row of (data ?? []) as Array<{ content_text: string | null }>) {
      if (!row.content_text) continue;
      const tokens = row.content_text
        .toLowerCase()
        .replace(/https?:\/\/\S+/g, " ")
        .split(/[^a-z0-9'-]+/g);

      for (const raw of tokens) {
        const word = raw.replace(/^['-]+|['-]+$/g, "");
        if (word.length < 3) continue;
        if (/^\d+$/.test(word)) continue;
        if (STOP_WORDS.has(word)) continue;
        counts.set(word, (counts.get(word) ?? 0) + 1);
      }
    }

    const words = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([word, count]) => ({ word, count }));

    return NextResponse.json({ words });
  } catch (err) {
    return toErrorResponse(err);
  }
}
