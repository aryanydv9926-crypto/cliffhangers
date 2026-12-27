// Supabase Edge Function: POST /functions/v1/cliffhangers-ai
// Secrets live in Supabase (Dashboard → Edge Functions → Secrets), never in this file or config.js.
// Required: OPENAI_API_KEY
// Injected automatically on hosted functions: SUPABASE_URL, and usually SUPABASE_ANON_KEY + SUPABASE_SERVICE_ROLE_KEY.
// New key system fallbacks (set only if the function logs an invalid API key):
//   SB_PUBLISHABLE_KEY  = the same public key as config.js (not a secret)
//   SUPABASE_SECRET_KEY = the project secret key (sb_secret_...). NEVER put this in frontend code.
// Optional: AI_MODEL, AI_FAST_MODEL, AI_DAILY_REQUESTS, AI_DAILY_LIGHT, AI_DAILY_TOKENS, ALLOWED_ORIGIN
import { createClient } from "npm:@supabase/supabase-js@2";
import { handle } from "./handler.ts";

const first = (...names: string[]) => {
  for (const n of names) {
    const v = Deno.env.get(n);
    if (v) return v;
  }
  return "";
};

const cors = () => ({
  "access-control-allow-origin": Deno.env.get("ALLOWED_ORIGIN") || "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
});

Deno.serve(async (req: Request) => {
  try {
    return await handle(req, {
      env: (k: string) => Deno.env.get(k),
      userClient: (authHeader: string) => createClient(
        Deno.env.get("SUPABASE_URL") || "",
        first("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY", "SB_PUBLISHABLE_KEY"),
        { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } },
      ),
      adminClient: () => createClient(
        Deno.env.get("SUPABASE_URL") || "",
        first("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "SB_SECRET_KEY"),
        { auth: { persistSession: false } },
      ),
      fetch: (u: string, i: any) => fetch(u, i),
    });
  } catch (e) {
    console.error("ai function failed", (e as Error).message);
    return new Response(JSON.stringify({ error: "AI is not configured on the server yet." }), {
      status: 500,
      headers: { ...cors(), "content-type": "application/json" },
    });
  }
});
