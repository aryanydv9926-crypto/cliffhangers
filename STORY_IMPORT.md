# Story Import & Project Builder

Integrated into Cliffhanger. Users upload an existing story (PDF, DOCX, or TXT); the app extracts text in the browser, analyses it with the secure AI Edge Function (no invented plot), shows an editable preview, then creates a normal Cliffhanger project.

## Entry points

- Sidebar: **Import Story**
- Dashboard hero: **Import Story with AI**
- My Projects header: **Import Story**

## Flow

1. **Upload** — drag-and-drop or browse. Validates type (PDF / DOCX / TXT) and size (max 20 MB).
2. **Extract** — client-side:
   - PDF → PDF.js text layer
   - DOCX → Mammoth
   - TXT → FileReader  
   Scanned (image-only) PDFs are processed with browser OCR (Tesseract.js, first 25 pages).
3. **Analyse** — text is sent in chunks to the existing Supabase Edge Function `ai` with `tool: "import"`, `mode: "analyze"`. The model is instructed to extract only what is present and mark missing fields as `"Not found in document"`.
4. **Preview** — editable project fields, characters (removable), episodes/chapters/scenes/locations when found, and a sample of the extracted text.
5. **Create** — inserts into existing tables:
   - `projects`
   - `characters`
   - `episodes` (Web Series)
   - `scenes`
   - `notes` (structure / chapters / locations)
   - `documents` (full extracted text)
   - optional `project_files` + Storage `project-files` bucket for the original binary

The new project opens in **Writing Studio** like any other project.

## Files changed / added

| File | Change |
|------|--------|
| `import-story.js` | **New** — UI, extraction, AI orchestration, project creation |
| `index.html` | PDF.js + Mammoth CDNs; load `import-story.js` |
| `app.js` | Nav item, `VIEWS.import`, dashboard + projects buttons |
| `styles.css` | Import UI styles |
| `logic.ts` | `import` / `analyze` tool + grounded JSON prompt |
| `supabase/functions/ai/logic.ts` | Same as root `logic.ts` (for deploy) |
| `STORY_IMPORT.md` | This document |
| `supabase/migrations/20261130000005_story_import.sql` | Optional import_history table (not required for core feature) |

## Deploy

### 1. Frontend (GitHub Pages)

Copy these files into the **root** of the `cliffhangers` repository (replace existing):

- `index.html`
- `app.js`
- `styles.css`
- `import-story.js` (new)
- `logic.ts` (updated — optional on frontend; Edge Function uses its own copy)
- `STORY_IMPORT.md` (optional)

Commit and push. Wait 1–2 minutes for Pages to rebuild.

### 2. AI Edge Function (required for analysis)

On a machine with the Supabase CLI:

```bash
npx supabase login
npx supabase link --project-ref ybexcpvvlxulgmgqtpxw
# Ensure function source includes updated logic.ts
cp logic.ts supabase/functions/ai/logic.ts   # if not already
npx supabase functions deploy ai
# Secrets (if not already set):
npx supabase secrets set ANTHROPIC_API_KEY=your_anthropic_key
npx supabase secrets set ALLOWED_ORIGIN=https://aryanydv9926-crypto.github.io
```

Without a deployed function + Anthropic key, extraction still works but **Analyse with AI** will fail with a clear error.

### 3. Database

No new tables are **required**. Existing tables and the `project-files` bucket are reused.

Optional history table (SQL Editor → run once):

```sql
-- see supabase/migrations/20261130000005_story_import.sql
```

### 4. Storage

Bucket `project-files` (private, 25 MB) is already defined in `setup.sql`. Path pattern: `<user_id>/<project_id>/<uuid>-filename`. RLS restricts access to the owner.

## Environment / secrets

| Name | Where | Notes |
|------|--------|--------|
| `ANTHROPIC_API_KEY` | Edge Function secrets | Required for analysis |
| `ALLOWED_ORIGIN` | Edge Function secrets | e.g. `https://aryanydv9926-crypto.github.io` |
| Publishable key | `config.js` | Already present; never put service_role in frontend |

## Accuracy rules (enforced in prompts + UI)

- Analysis must be based on uploaded text only.
- Missing fields → empty or `"Not found in document"`.
- Original extracted text is stored as a Writing Studio document.
- User confirms before any project is created.
- Optional keep-original stores the binary privately; never public.

## Limitations

- **Scanned PDFs**: automatic client-side OCR via Tesseract.js (limited to first 25 pages for performance).
- **Password-protected PDFs**: rejected with a clear message.
- **Very large novels**: text is capped (~180k chars) for analysis; full text is still stored in the document row up to DB limits; analysis runs in chunks and merges.
- **Novel type**: stored as `Movie` project type (existing schema enum) with chapters in notes; schema does not yet have a dedicated Novel type.
- **AI must be deployed**: frontend cannot call Anthropic directly (by design).

## Manual test checklist

- [ ] TXT short story → extract → analyse → preview → create → appears after refresh
- [ ] DOCX → same
- [ ] Text PDF → same
- [ ] Image-only PDF → OCR runs automatically (or clear error if library fails)
- [ ] Password PDF → clear error
- [ ] Empty / corrupt file → clear error
- [ ] Cancel during processing
- [ ] Remove a character in preview before create
- [ ] Keep original file → row in `project_files` + object in Storage
- [ ] Another user cannot read the project (RLS)
- [ ] Existing dashboard / editor / AI Studio still work
