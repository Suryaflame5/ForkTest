import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/persistence/supabase-adapter";
import { buildSampleSession } from "@/lib/sample-data";

export async function GET() {
  const persistenceMode = isSupabaseConfigured() ? "supabase" : "local_browser";
  const session = buildSampleSession(persistenceMode);
  return NextResponse.json({ session });
}
