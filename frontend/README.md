# MeetMyResume

Single-user resume optimizer. Upload your resume + a job description and get:

- a **tailored cover letter** for that role,
- an **ATS-optimized resume** with keyword edits highlighted (green = added, struck-through = replace),
- a **strengths & weaknesses** analysis with actionable suggestions.

Built on Next.js (App Router) — the API routes are the backend, so there's one
process and one command. Resume parsing, URL scraping, and the AI call all
happen server-side; **your API key is never sent to the browser**.

## Privacy

No accounts, no database. Uploaded files are parsed **in memory** and discarded.
Everything you see lives in your browser's `sessionStorage` only — close the tab
and it's gone.

## Run it

```bash
npm install
cp .env.local.example .env.local    # then paste your API key
npm run dev                         # http://localhost:3000
```

Uses any **OpenAI-compatible** provider. Default is **OpenRouter** — get a free
key at https://openrouter.ai/keys. Switch providers by editing `.env.local`
only (`AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`); Groq and Ollama examples are in
`.env.local.example`.

## Stack

- **Next.js 16 + React 19 + Tailwind CSS 4**
- **AI:** any OpenAI-compatible API (OpenRouter by default; `meta-llama/llama-3.3-70b-instruct:free`)
- **Resume parsing:** `pdf-parse` (PDF) and `mammoth` (DOCX)
- **Job-URL scraping:** `fetch` + `cheerio`

## API routes

| Route | Does |
|---|---|
| `POST /api/parse-resume` | multipart file → extracted text |
| `POST /api/fetch-job` | `{ url }` → scraped job text |
| `POST /api/analyze` | `{ resumeText, jobText }` → cover letter, resume diff, S&W |

## Tests

```bash
npm run selfcheck   # asserts the HTML→text scrape and Gemini JSON parsing
```
