// Supabase Edge Function: POST /functions/v1/ai
// Secrets (never in frontend code): ANTHROPIC_API_KEY. Optional: AI_MODEL, AI_DAILY_REQUESTS, AI_DAILY_TOKENS, ALLOWED_ORIGIN
import { createClient } from "npm:@supabase/supabase-js@2";
import { handle } from "./handler.ts";

Deno.serve((req: Request) => handle(req, {
  env: (k: string) => Deno.env.get(k),
  userClient: (authHeader: string) => createClient(Deno.env.get("SUPABASE_URL")!, (Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SB_PUBLISHABLE_KEY"))!,
    { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } }),
  adminClient: () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } }),
  fetch: (u: string, i: any) => fetch(u, i),
}));
