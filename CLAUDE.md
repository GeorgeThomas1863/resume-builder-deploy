# resume-builder-deploy

Shared resume tailoring tool: a browser reads a DOCX or PDF, sends extracted text and a pasted job description through two AI passes, and downloads a tailored DOCX.

**The server never receives or parses uploaded resume files.** Resume parsing, document generation, metadata stamping and downloads belong in the browser. Never store resumes or generated documents on the server. The browser swaps the name and contact details for placeholders before sending the text, so neither the server nor the AI sees them, and puts them back into the finished document.

Keep changes and replies concise. Do not commit, push, or rewrite Git history; the user owns all commits. Never read or print `.env*` or other secret files without explicit permission.

## Stack

- Node 24+, TypeScript ES modules, Express 5, express-session.
- Plain TypeScript browser UI, bundled by Vite; no framework.
- OpenAI, Anthropic and local OpenAI-compatible providers.
- Browser libraries: mammoth, pdf.js, docx, JSZip and `@newmean-ai/pii` (on-device personal-details model, pinned to 1.7.3). The server also uses JSZip to read the owner's metadata template.
- TypeScript checks and Vitest; jsdom for client tests. No database.

## Commands

```sh
npm ci
npm run dev       # Watch the client build and restart the server on changes
npm run build     # Vite client build into dist/client
npm run fetch-model # Download/verify the PII model files (runs automatically before dev and build)
npm run start     # Run the TypeScript server directly with Node 24
npm run typecheck # Check client and server TypeScript; no emitted server JS
npm run test      # Vitest once
npm run check     # Type checks, then tests
node tests/fixtures/generate-fixtures.ts # Regenerate synthetic resume fixtures
```

Local dev/start scripts load optional `.env` then `.env.local` using Node flags; existing shell variables take precedence. Build before starting when not using dev mode.

## Architecture

The map below describes the target layout in `.claude/specs/resume-builder-deploy.md`; partitions may still be implementing modules.

```text
src/shared/
  models.ts             Provider/model lists, labels, defaults and limits
  resume-types.ts       Resume JSON, submit and metadata types
src/server/
  app.ts                Load config, create the app, listen
  create-app.ts         Express, trust proxy, sessions, JSON limit, static files, error handlers
  config.ts             Environment loading and required-variable checks
  router.ts             Route definitions
  auth.ts               Site/admin auth, timing-safe passwords, rate limits, guards
  submit.ts             Validate request, call pipeline, respond
  pipeline.ts           Builder -> screener -> checked JSON; draft fallback
  ai.ts                 Provider clients and requests; returns text plus token usage
  ai-cost.ts            Log tokens, time and dollar cost per AI pass and per run
  event-stream.ts       Start a line-by-line event reply and write each event
  debug-log.ts          Log everything sent to the browser when LOG_SENT_DATA is on (testing only)
  messages.ts           Prompts, user messages and schemas
  model-lineup.ts       Model discovery and lineup persistence
  model-compat.ts       Structured-output compatibility checks
  model-control.ts      Lineup and update-models route handlers
  docx-template.ts      Read owner's template XML once at startup
  safe-error.ts         Log-safe failure descriptions
  pages.ts              Auth/main/error pages
src/client/
  *.html                Main, auth and error pages
  main.ts, auth.ts, error.ts   Page entry points
  api.ts                JSON fetch helper
  event-stream.ts       Read line-by-line progress events (POST /submit, POST /update-models)
  resume-input.ts       File checks, extraction and 24-hour localStorage cache
  personal-details.ts   Detect name/contact details, swap them for placeholders, restore them
  pii-model.ts          Load the on-device personal-details model and list what it finds
  resume-docx.ts        Word document layout
  docx-metadata.ts      Dates, editing time and author replacement
  filename.ts           Download filename
  download.ts           Blob download
  form.ts, events.ts, submit.ts, loading.ts, modal.ts,
  update-models.ts, model-select.ts   UI and request flow
  styles.css, media-styles.css       Styling
  public/images/        Static images
  public/models/pii-medium/   Self-hosted model files; git-ignored, downloaded by scripts/fetch-pii-model.ts
prompts/                Classic/verbose builder and screener prompts
scripts/fetch-pii-model.ts   Download the model release the installed package pins, checked against its SHA-256 values
tests/                  Server/client tests and synthetic fixtures
vite.config.ts          Multi-page build, root src/client, output dist/client
vitest.config.ts         Test environments
tsconfig.*.json         Shared, client and server checks
Dockerfile, docker-compose.yml, .dockerignore   Container deployment
```

## Data flow and routes

1. Browser validates and extracts a selected DOCX/PDF. It keeps text, filename and automatically detected personal details (name and contact items, found by rules plus the on-device model) in localStorage for 24 hours; Delete Resume clears them. Scanned PDFs have no text support.
   Before sending, the browser replaces the name, last name and every contact item (plus any email, phone or link found anywhere) with `[NAME]`, `[LAST_NAME]` and `[CONTACT_n]`. The AI returns no name or contact fields; the browser restores placeholders in its reply and builds the header from its own copy.
2. Browser sends JSON containing `resumeText`, pasted `jobInput` and AI options to `POST /submit`. The server validates a maximum 1 MB JSON body (invalid requests get a JSON 400), then streams one JSON event per line (`application/x-ndjson`): `progress` messages, then `done` with the resume or `error`. The screener's `audit` findings stay on the server and are stripped from the resume. The loading screen shows a three-step checklist. Screener failure falls back to the valid builder draft. Never log request bodies or resume text.
3. Browser builds the DOCX, fetches template XML, stamps metadata and author, constructs the filename and downloads a Blob. All jobs and education entries render; there is no fixed job count.

| Route | Purpose |
| --- | --- |
| `GET /` | Auth page or authenticated main page |
| `POST /site-auth-route` | Site password login |
| `GET /check-admin-auth` | Check admin session status |
| `POST /admin-auth-submit` | Admin password login |
| `POST /submit` | Authenticated two-pass AI generation |
| `GET /model-lineup` | Authenticated current lineup |
| `POST /update-models` | Admin-only model update; streams progress lines, then the result |
| `GET /docx-metadata-template` | Authenticated template XML; null fields if unavailable |
| `GET /401` | Wrong-password page; unmatched routes use error pages |

No upload, check-file, delete-resume or default-save-dir endpoints exist.

## Environment variables

`src/server/config.ts` owns environment loading and defaults. Startup fails naming any missing required variable.

| Variable | Required / default |
| --- | --- |
| `PORT` | Required; integer 1-65535 |
| `SESSION_SECRET` | Required; session signing secret |
| `PW` | Required; site password |
| `ADMIN_PW` | Required; admin password |
| `HOST` | `127.0.0.1`; Compose sets `0.0.0.0` |
| `NODE_ENV` | `development`; Compose sets `production` |
| `OPENAI_API_KEY` | Optional at startup; configure for OpenAI |
| `OPENAI_API_BASE_URL` | Optional OpenAI endpoint override; no config default |
| `ANTHROPIC_API_KEY` | Optional at startup; configure for Anthropic |
| `LOCAL_API_KEY` | Optional at startup; configure for the local provider |
| `LOCAL_API_BASE_URL` | Optional at startup; configure for the local provider |
| `MODEL_LINEUP_PATH` | `config/model-lineup.json`; Compose sets `/data/model-lineup.json` |
| `INJECT_DOC_DEFAULT_PATH` | Optional owner's DOCX metadata template; no default |
| `LOG_SENT_DATA` | Off; `on` logs everything sent to the browser, resume text included. Testing only, never in production |

## Docker

Configure the production `.env` with required variables and provider credentials. Place the optional metadata template in host `./config/` and set `INJECT_DOC_DEFAULT_PATH=/app/config/<file>.docx` in the production `.env`. The container mounts that directory read-only; template author/company metadata can reach authenticated browsers.

```sh
docker compose up -d --build
docker compose exec app whoami # node
docker compose logs -f app
docker compose down           # Preserve the lineup volume
```

Compose publishes only `127.0.0.1:${PORT}` and injects `.env` plus optional `.env.local`; the container command uses no env-file flags. Keep the interpolated host/container `PORT` aligned with the service's effective `PORT`, including any shell or `.env.local` overrides.

The two-stage `node:24-slim` image builds the client (its `prebuild` step downloads the PII model from Hugging Face, so the build needs internet access), installs only production runtime dependencies and runs server `.ts` directly as `node`. Any library imported by server code, including JSZip for the template reader, must be in production dependencies.

The named `lineup-data` volume mounts at `/data`, owned by `node`, and persists only the updated model lineup. `docker compose down -v` deletes it. Resume files never belong there. JSON logs rotate at 10 MB with three files retained.

## Gotchas

- `/submit` and `/update-models` stream their replies and send `X-Accel-Buffering: no` so nginx passes each progress line on as it arrives; if progress shows up all at once behind a proxy, that proxy is buffering.
- Each AI pass logs a `[cost]` line (tokens, seconds, dollars). Prices live in `MODEL_PRICES` in `src/shared/models.ts` and must be updated by hand when providers change prices or new models are added; a model without a price logs "no price listed".
- `LOG_SENT_DATA=on` logs resume text sent to the browser. It is for testing only; leave it unset or `off` in the production `.env`. Startup warns in the log while it is on.
- Host nginx needs `proxy_read_timeout` raised, for example to `600s`: two AI passes can take minutes; nginx defaults to 60 seconds.
- `trust proxy 1` assumes exactly one proxy in front of Express. Production cookies are secure; authenticated use needs HTTPS through that proxy. The loopback HTTP URL can serve the auth page.
- Sessions and auth rate-limit counters live in memory. Restarting logs everyone out and resets counters. There is no persistent session store.
- Model lists and defaults live only in `src/shared/models.ts`. Persisted lineup updates override fallbacks; do not duplicate model lists elsewhere.
- Template XML loads once at startup; restart after changing the template. An absent/unreadable template yields null XML fields and does not block downloads.
- The PII model files are not in git. `predev` and `prebuild` fetch the release the installed `@newmean-ai/pii` pins, so upgrading the package fetches matching files on the next dev or build. Missing or mismatched files make uploads fall back to rules only (logged as a browser console warning).
- No prebuilt mode, hidden text, server-side resume storage, job-link fetching, OCR or output format besides DOCX.
