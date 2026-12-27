# Cliffhanger — Cinematic Writing Studio

Every Story Deserves a Cinematic Ending.

Live site: https://aryanydv9926-crypto.github.io/cliffhangers/

This is a **static** site (no build step). GitHub Pages serves the files from the repository root.

## Required files for the live website

| File | Purpose |
|------|---------|
| `index.html` | Main entry point (loads PDF.js, Mammoth, Tesseract.js OCR, GSAP, Lucide) |
| `config.js` | Supabase project URL + publishable key (public) |
| `supabase-client.js` | Supabase client + connection health checks |
| `app.js` | Dashboard, projects, editor, auth, screenplay mode |
| `ai.js` | AI Studio UI + calls to the Edge Function |
| `import-story.js` | Document upload (PDF/DOCX/TXT) + OCR + AI analysis + project creation |
| `localdb.js` | Offline / local fallback (used only when Supabase is unavailable) |
| `styles.css` | All styles (premium dark cinematic theme) |
| `.nojekyll` | Required so GitHub Pages does not process the site with Jekyll |

## Supabase

- Project URL: `https://ybexcpvvlxulgmgqtpxw.supabase.co`
- Publishable key is in `config.js` (safe for public repos — RLS protects the data)
- Database: tables + RLS already set up (see migration SQL files)
- Full setup guide: **[SUPABASE_SETUP.md](SUPABASE_SETUP.md)**

## Deploying / updating the website

1. Download / extract the project.
2. Upload **all required files** to the **root** of the `cliffhangers` GitHub repository (replace existing files).
3. Wait 1–2 minutes for GitHub Pages to rebuild.
4. Open https://aryanydv9926-crypto.github.io/cliffhangers/

## AI Edge Function (OpenAI)

The AI features call the Supabase Edge Function named **`cliffhangers-ai`**.

Source files (deploy these):

- `index.ts`, `handler.ts`, `logic.ts`

Deploy:

```bash
npx supabase login
npx supabase link --project-ref ybexcpvvlxulgmgqtpxw
npx supabase functions deploy cliffhangers-ai
npx supabase secrets set OPENAI_API_KEY=sk-your-openai-key
npx supabase secrets set ALLOWED_ORIGIN=https://aryanydv9926-crypto.github.io
# optional:
npx supabase secrets set AI_MODEL=gpt-4o
npx supabase secrets set AI_FAST_MODEL=gpt-4o-mini
```

## Key features

- **Story Import**: PDF / DOCX / TXT upload with drag-and-drop, client-side extraction, **OCR for scanned PDFs** (Tesseract.js), grounded AI analysis, editable preview, one-click project creation.
- **AI Studio**: Story Generator, Screenplay Assistant, **Six-Episode Series Generator**, Character Intelligence, Dialogue tools, Plot-hole detector, Story analyzer, Scene expander, Ending generator, context-aware Chat.
- **Writing Studio**, rich character profiles, episodes, scenes, documents, ideas, notes.
- Premium dark cinematic UI with light theme toggle.
- Full Row Level Security — each user only sees their own data.

## Security

- Never put a `service_role` or `sb_secret_` key in any frontend file.
- `supabase-client.js` refuses to start if it detects a secret key.
- All private data is protected by Row Level Security (RLS).
- OpenAI API key lives only in Supabase secrets (Edge Function).

## Optional / supporting files

- `studio.js`, `studio-ai.js`, `studio-core.js` — work-in-progress editor experiments (not loaded by `index.html`)
- Numbered migration SQL files + `setup.sql` — database schema (already applied)
- `handler.ts`, `index.ts`, `logic.ts` — Edge Function source (deploy as `cliffhangers-ai`)
- `STORY_IMPORT.md` — detailed import documentation
