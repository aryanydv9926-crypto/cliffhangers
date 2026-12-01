# Cliffhanger — Cinematic Writing Studio

Every Story Deserves a Cinematic Ending.

Live site: https://aryanydv9926-crypto.github.io/cliffhangers/

This is a **static** site (no build step). GitHub Pages serves the files from the repository root.

## Required files for the live website

| File | Purpose |
|------|---------|
| `index.html` | Main entry point |
| `config.js` | Supabase project URL + publishable key (public) |
| `supabase-client.js` | Supabase client + connection health checks |
| `app.js` | Dashboard, projects, editor, auth, screenplay mode |
| `ai.js` | AI Studio UI + calls to the `ai` Edge Function |
| `localdb.js` | Offline / local fallback (used only when Supabase is unavailable) |
| `styles.css` | All styles |
| `.nojekyll` | Required so GitHub Pages does not process the site with Jekyll |

## Supabase (new project)

- Project URL: `https://ybexcpvvlxulgmgqtpxw.supabase.co`
- Publishable key is in `config.js` (safe for public repos — RLS protects the data)
- Database: 16 tables + RLS (already set up)
- Full setup guide: **[SUPABASE_SETUP.md](SUPABASE_SETUP.md)**

## Deploying / updating the website

1. Download the project ZIP.
2. Extract it.
3. Upload **all files and the `supabase/` folder** to the **root** of the `cliffhangers` GitHub repository (replace existing files).
4. Wait 1–2 minutes for GitHub Pages to rebuild.
5. Open https://aryanydv9926-crypto.github.io/cliffhangers/

## AI Edge Function

The AI features call the Supabase Edge Function named `ai`.

Deploy it once (see `SUPABASE_SETUP.md`):

```bash
npx supabase login
npx supabase link --project-ref ybexcpvvlxulgmgqtpxw
npx supabase functions deploy cliffhangers-ai
npx supabase secrets set OPENAI_API_KEY=your_openai_key_here
npx supabase secrets set ALLOWED_ORIGIN=https://aryanydv9926-crypto.github.io
```

## Optional / supporting files

- `studio.js`, `studio-ai.js`, `studio-core.js` — work-in-progress editor experiments (not loaded by `index.html`)
- `supabase/` — migrations, setup SQL, and the `ai` Edge Function source
- `setup.sql` + numbered migration files — database schema (already applied on your project)
- `handler.ts`, `index.ts`, `logic.ts` (root copies) — same as the Edge Function files for convenience

## Security

- Never put a `service_role` or `sb_secret_` key in any frontend file.
- `supabase-client.js` refuses to start if it detects a secret key.
- All private data is protected by Row Level Security (RLS).
