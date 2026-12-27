# Cliffhanger — Supabase setup

Project: `https://ybexcpvvlxulgmgqtpxw.supabase.co`

The browser only has the **publishable** key (in `config.js`). That key is public by design.
Row Level Security is what keeps each writer's stories private.

Never put any of these in `config.js` or any other frontend file:

- the **secret** key (`sb_secret_...`)
- the legacy **service_role** key
- `OPENAI_API_KEY` (or any other secret)

## What the app actually stores

Run **one** script on the new project. It creates only the tables the source code reads and writes.

| Table | What it is | Who can see rows |
|---|---|---|
| `projects` | Movie / series. Soft-deleted with `deleted_at`. | Only `user_id = auth.uid()` |
| `episodes` | Episodes of a project | Owner, and the project must be theirs |
| `documents` | Writing Studio pages (HTML story text, word count) | Owner + their project |
| `characters` | Character profiles | Owner + their project |
| `scenes` | Scenes and storyboard frames | Owner + their project |
| `dialogues` | Dialogue Studio lines | Owner + their project |
| `ideas` | Ideas Vault. `project_id` may be empty | Owner. Linked project must be theirs |
| `notes` | Notes & Research, including World Builder categories | Owner + their project |
| `ai_usage` | Daily AI request/token counters. No story text | You can read your own row. Only the Edge Function (service role) can write |
| `writing_prefs` | Editor language / check toggles (one row per user) | Only that user |
| `document_versions` | Editor history snapshots | Owner of that document |
| `correction_history` | Corrections the writer accepted | Owner of that document |
| `profiles` | Display name, role, bio, photo. Created on signup | Only that user |
| `project_settings` | Per-project editor defaults | Owner of that project |
| `story_outlines` | Ordered beats | Owner of that project |
| `project_files` | Metadata for private uploads | Owner of that project |

Storage buckets:

- `covers` — public images (covers, photos, storyboard frames), 5 MB, jpeg/png/webp/gif. Path must start with the user's id.
- `project-files` — private documents, 25 MB. Path: `<user id>/<project id>/<file>`.

Relationships: `episodes`, `documents`, `characters`, `scenes`, `dialogues`, and `notes` belong to `projects` and are deleted with the project. `scenes.episode_id` and `ideas.project_id` are cleared if the parent goes away. `documents.episode_id` is removed with the episode. `document_versions` belong to a document. `profiles.id` is the auth user id.

Login in the app is email + password (`signInWithPassword` / `signUp`). If email confirmation is on, the screen says to check your inbox, then log in. That matches this project: the Email provider is already enabled and confirmation is required.

## Do this in the Supabase dashboard

### 1. Create the database

1. Open the project **ybexcpvvlxulgmgqtpxw**.
2. Go to **SQL Editor → New query**.
3. Paste the entire file `supabase/setup.sql`.
4. Press **Run** once.
5. The last result must list **16 tables**, each with `rls_enabled = true`.

That file is safe to run again. It does not drop your tables.

You do **not** also need to run the numbered files. They are the same script split apart, in this order, only if you prefer to run them separately:

1. `supabase/migrations/20261124000001_core_schema.sql`
2. `supabase/migrations/20261124000002_ai_usage.sql`
3. `supabase/migrations/20261124000003_writing_studio.sql`
4. `supabase/migrations/20261124000004_profiles_files_settings.sql`

Optional, before that: `supabase/inspect.sql` is read-only and only lists what already exists.

### 2. Email login

Already checked on this project: Email is on, phone and social logins are off, signups are allowed, and new accounts must confirm their email.

Still set the links, or confirmation mail will point at the wrong site:

1. **Authentication → URL Configuration**.
2. **Site URL:** `https://aryanydv9926-crypto.github.io/cliffhangers/`
3. **Redirect URLs:** add `https://aryanydv9926-crypto.github.io/cliffhangers/**`
4. Leave **Confirm email** enabled.
5. **Authentication → Providers → Email** stays enabled.
6. The built-in mailer only sends a few messages an hour. If a confirmation never arrives, check spam and **Authentication → Logs**. Custom SMTP can be added later under **Authentication → Emails**. It is not required to turn the site on.

The published site that exists today is `/cliffhangers/` (plural). `https://aryanydv9926-crypto.github.io/cliffhanger/` is not a GitHub Pages site.

### 3. Deploy the `ai` Edge Function

The function is **not deployed yet**. The code is `supabase/functions/ai/` (`index.ts`, `handler.ts`, `logic.ts`). It checks the caller's login itself, so the gateway must not reject the new signing keys.

On your computer, in this project folder:

```bash
npx supabase login
npx supabase link --project-ref ybexcpvvlxulgmgqtpxw
npx supabase functions deploy cliffhangers-ai
npx supabase secrets set OPENAI_API_KEY=sk-your-openai-key
npx supabase secrets set ALLOWED_ORIGIN=https://aryanydv9926-crypto.github.io
# optional model overrides:
# npx supabase secrets set AI_MODEL=gpt-4o
# npx supabase secrets set AI_FAST_MODEL=gpt-4o-mini
```

Deploy the function as **`cliffhangers-ai`** (this is the name the frontend calls). Do not turn gateway JWT verification back on unless you intentionally change the client.

If the function log says the API key is invalid, the hosted runtime did not inject a usable public key. Then:

```bash
npx supabase secrets set SB_PUBLISHABLE_KEY=sb_publishable_Y4VpYVJtEF6kHdSb53hKqg_1kDfOimY
```

That value is the same public key as `config.js`. If usage tracking says it is unavailable, set the project **secret** key only as a function secret named `SUPABASE_SECRET_KEY`. Do that in the dashboard (**Edge Functions → Secrets**). Do not paste it into the website, into GitHub, or into `config.js`.

Optional secrets (defaults are already in the function): `AI_MODEL`, `AI_FAST_MODEL`, `AI_DAILY_REQUESTS` (60), `AI_DAILY_LIGHT` (800), `AI_DAILY_TOKENS` (600000).

### 4. Publish the website

`config.js` now points at this project. Put these files on the GitHub Pages branch for `aryanydv9926-crypto/cliffhangers` and wait for Pages to refresh. The page is a static site: there is no build step.

After you are logged in, open **Settings → Run connection check**. It looks up all 16 tables, checks that you cannot write as another user, and calls the `ai` function's health action (that action does not call Claude and does not reveal any secret).
