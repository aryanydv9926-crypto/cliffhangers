import { validate, buildPrompt, formatContext, parseJson, isLight, LIMITS } from "./logic.ts";

export async function handle(req: Request, deps: any): Promise<Response> {
  const cors = {
    "access-control-allow-origin": deps.env("ALLOWED_ORIGIN") || "*",
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
    "access-control-allow-methods": "POST, OPTIONS",
  };
  const J = (o: any, s = 200, h: any = {}) =>
    new Response(JSON.stringify(o), { status: s, headers: { ...cors, "content-type": "application/json", ...h } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return J({ error: "Method not allowed." }, 405);

  // 1) authenticate (Supabase JWT)
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return J({ error: "Please log in to use AI." }, 401);
  const userClient = deps.userClient(authHeader);
  const { data: u, error: ue } = await userClient.auth.getUser(authHeader.slice(7));
  const user = u?.user;
  if (ue || !user) return J({ error: "Your session has expired. Please log in again." }, 401);

  // 2) validate request
  const raw = await req.text();
  if (raw.length > LIMITS.body) return J({ error: "Request is too large." }, 413);
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return J({ error: "Invalid JSON." }, 400);
  }

  if (body && body.tool === "health") {
    // diagnostics only: never calls OpenAI, never reveals secret values
    let usageTable = false;
    try {
      const r = await deps.adminClient().from("ai_usage").select("user_id").limit(1);
      usageTable = !r.error;
    } catch {
      /* table missing */
    }
    const model = deps.env("AI_MODEL") || "";
    return J({
      kind: "health",
      ok: true,
      keyConfigured: !!deps.env("OPENAI_API_KEY"),
      usageTable,
      model: model || "(set AI_MODEL secret)",
    });
  }

  const v = validate(body);
  if (v.error) return J({ error: v.error }, 400);
  const val = v.value;

  const key = deps.env("OPENAI_API_KEY");
  if (!key) {
    console.error("OPENAI_API_KEY is not set");
    return J({ error: "AI is not configured on the server yet." }, 500);
  }

  // 3) project context — loaded with the USER's token (RLS)
  let ctxText = "";
  let focus: any = null;
  if (val.projectId) {
    const pj = await userClient
      .from("projects")
      .select("*")
      .eq("id", val.projectId)
      .is("deleted_at", null)
      .limit(1);
    const project = pj.data?.[0];
    if (pj.error || !project || project.user_id !== user.id) {
      return J({ error: "Project not found." }, 404);
    }
    const rows = async (t: string, f: (q: any) => any) => {
      const r = await f(userClient.from(t).select("*").eq("project_id", val.projectId));
      if (r.error) throw new Error(r.error.message);
      return r.data || [];
    };
    try {
      const [characters, episodes, dialogues, notes, scenes] = await Promise.all([
        rows("characters", (q) => q.order("created_at", { ascending: true }).limit(60)),
        rows("episodes", (q) => q.order("number", { ascending: true }).limit(100)),
        rows("dialogues", (q) => q.order("created_at", { ascending: true }).limit(60)),
        rows("notes", (q) =>
          q
            .in("category", ["World-building", "Location", "Culture", "History", "Rules & Magic", "Technology"])
            .limit(40)
        ),
        rows("scenes", (q) => {
          if (Array.isArray(val.sceneIds) && val.sceneIds.length === 0) return q.limit(0);
          const scoped = val.sceneIds ? q.in("id", val.sceneIds) : q;
          return scoped.order("number", { ascending: true }).limit(200);
        }),
      ]);
      ctxText = formatContext({ project, characters, episodes, dialogues, notes, scenes }, val.include);
      if (val.input.characterId) {
        focus = characters.find((c: any) => c.id === val.input.characterId) || null;
      }
      if (val.input.characterId && !focus) {
        return J({ error: "Character not found in this project." }, 404);
      }
    } catch (e) {
      console.error("context load failed", (e as Error).message);
      return J({ error: "Could not load project context." }, 500);
    }
  }

  // 4) usage limits (fail closed)
  const admin = deps.adminClient();
  const light = isLight(val.tool, val.mode);
  const reqLimit = light
    ? Number(deps.env("AI_DAILY_LIGHT")) || 800
    : Number(deps.env("AI_DAILY_REQUESTS")) || 60;
  const tokLimit = Number(deps.env("AI_DAILY_TOKENS")) || 600000;
  const bump = light
    ? await admin.rpc("ai_bump_light", { p_user: user.id, p_limit: reqLimit, p_tok_limit: tokLimit })
    : await admin.rpc("ai_bump_usage", { p_user: user.id, p_req_limit: reqLimit, p_tok_limit: tokLimit });
  if (bump.error || !bump.data) {
    console.error("usage check failed", bump.error?.message);
    return J({ error: "AI usage tracking is unavailable. Run the AI migrations (v3 and v4)." }, 500);
  }
  if (!bump.data.allowed) {
    return J({ error: "You have reached today's AI usage limit. It resets at midnight UTC.", code: "limit" }, 429);
  }

  // 5) call OpenAI Chat Completions (server-side only)
  const p = buildPrompt(val, ctxText, focus);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 90000);

  const openaiMessages = [{ role: "system", content: p.system }, ...p.messages];

  // Prefer secrets already set on the project
  const model = p.fast
    ? deps.env("AI_FAST_MODEL") || deps.env("AI_MODEL") || "gpt-4o-mini"
    : deps.env("AI_MODEL") || "gpt-4o";

  let res: Response;
  try {
    res = await deps.fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: ac.signal,
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: p.maxTokens,
        messages: openaiMessages,
      }),
    });
  } catch (e) {
    clearTimeout(timer);
    return (e as Error).name === "AbortError"
      ? J({ error: "The AI took too long. Please retry." }, 504)
      : J({ error: "Could not reach the AI service. Please retry." }, 502);
  }
  clearTimeout(timer);

  if (!res.ok) {
    let errBody: any = null;
    try {
      errBody = await res.json();
    } catch {
      /* ignore */
    }
    const errMsg = String(errBody?.error?.message || errBody?.error || "");
    console.error("openai status", res.status, errMsg);

    if (res.status === 401 || res.status === 403) {
      return J({ error: "AI is not configured correctly on the server (invalid API key)." }, 500);
    }
    if (res.status === 429) {
      const retryAfter = res.headers.get("retry-after") || "20";
      if (/quota|billing|exceeded your current quota/i.test(errMsg)) {
        return J(
          { error: "OpenAI quota or billing limit reached. Check your OpenAI account.", code: "quota" },
          429,
          { "retry-after": retryAfter }
        );
      }
      return J(
        { error: "The AI is rate-limited right now. Please retry in a moment.", code: "rate" },
        429,
        { "retry-after": retryAfter }
      );
    }
    if (res.status === 400) {
      return J({ error: "The AI request was rejected (bad request). Please retry with different input." }, 400);
    }
    if (res.status >= 500) {
      return J({ error: "The AI service is busy. Please retry." }, 503);
    }
    return J({ error: "The AI could not process this request." }, 502);
  }

  const out = await res.json();
  const text = (out.choices?.[0]?.message?.content || "").trim();
  const tin = out.usage?.prompt_tokens || 0;
  const tout = out.usage?.completion_tokens || 0;

  await admin.rpc("ai_add_tokens", { p_user: user.id, p_in: tin, p_out: tout });

  const usage = {
    input: tin,
    output: tout,
    requestsToday: bump.data.requests,
    dailyLimit: reqLimit,
  };

  if (!text) return J({ error: "The AI returned an empty response. Please retry." }, 502);

  if (p.json) {
    const j = parseJson(text);
    return j
      ? J({ kind: "json", result: j, usage })
      : J({ kind: "text", result: text, parseError: true, usage });
  }
  return J({ kind: "text", result: text, usage });
}
