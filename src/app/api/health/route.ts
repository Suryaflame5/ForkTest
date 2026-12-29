import { connection, NextResponse } from "next/server";
import { getGeminiModelName, isGeminiConfigured } from "@/lib/ai/gemini-client";
import { isSupabaseConfigured } from "@/lib/persistence/supabase-adapter";

export async function GET() {
  await connection();
  const geminiConfigured = isGeminiConfigured();
  const supabaseConfigured = isSupabaseConfigured();

  return NextResponse.json({
    ok: true,
    product: "ForkTest",
    team: "NovyraX",
    ai: {
      configured: geminiConfigured,
      provider: "gemini",
      model: geminiConfigured ? getGeminiModelName() : null,
    },
    persistence: {
      mode: supabaseConfigured ? "supabase" : "local_browser",
      supabaseConfigured,
    },
  });
}
