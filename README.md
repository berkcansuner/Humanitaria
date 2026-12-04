# Humanitaria

Humanitaria answers questions about humanitarian crises from ReliefWeb reports, with a
numbered citation on every claim. It is built for monitoring and evaluation (M&E) teams and
humanitarian analysts who have to cite what they write.

**Live demo:** https://humanitaria.onrender.com (free hosting: the first request after a
quiet period can take up to a minute while the server wakes up)

## What it does

- **Cited answers in English or Turkish.** Answers are written only from the reports the
  system retrieves, and each `[n]` opens the original report with its publisher and date. If
  nothing relevant is found, it says so instead of answering from the model's memory. The
  country, sector and dates are picked out of the question and used as search filters.
- **M&E reports.** Pick a country, sector, period and language, then choose one of three
  report types: situation, indicator monitoring or needs assessment. Reports use the same
  citations, are saved to your account and export to PDF. The form offers only the
  countries and sectors that have at least five reports in the chosen period, so a report
  always has material to draw on.
- **A rolling 12-month index.** A scheduled GitHub Actions workflow triggers an incremental
  ingest of new ReliefWeb reports. Reports older than a year are pruned, and each country
  keeps its newest 1,400.
- **English and Turkish interface.** Everything the app says, country and sector names
  included, is available in both languages. A report's own language is chosen separately.
- **Accounts.** Email and password or Google sign-in. Deleting an account removes its
  conversations and reports.

## Architecture

```
ReliefWeb API → ingestion pipeline → Postgres + pgvector (Supabase: chunks + documents)
                                            ↓
User → Vue 3 frontend → FastAPI → retrieval (pgvector + MMR + rerank) → Gemini (answer)
                            ↑                 ↑
            query processor (filters)   Gemini embeddings (768-dim)
```

| Layer | Technology |
|---|---|
| Chat and query processing | Google Gemini `gemini-3.5-flash-lite` (OpenAI-compatible endpoint) |
| Reports | Google Gemini `gemini-3.8-flash` |
| Embeddings | Google Gemini `gemini-embedding-001`, truncated to 768 dimensions |
| Vector search | Postgres + pgvector on Supabase (`halfvec(768)`, HNSW index) |
| Reranking | Voyage `rerank-3-lite`, scoring each chunk with its document's title (Pinecone Inference `bge-reranker-v2-m3` as a switchable alternative; rerank API only, no data stored) |
| Backend | Python 3.12, FastAPI, LangChain (LCEL), server-sent events for streaming |
| Frontend | Vue 3, Vite |
| Hosting and CI | Render (Docker), GitHub Actions |

## Running it locally

Requirements: Python 3.12, Node.js, and a Postgres database with the `vector` extension
(vector search only works on Postgres).

1. Create a virtual environment and install the dependencies:
   ```bash
   python -m venv venv
   source venv/bin/activate      # Windows: venv\Scripts\activate
   pip install -r requirements.txt
   ```
2. Copy `.env.example` to `.env` and fill in at least:
   - `GEMINI_API_KEY` for chat, reports and embeddings
   - `DATABASE_URL` for Postgres with pgvector
   - `RELIEFWEB_APPNAME` for the ReliefWeb API

   `VOYAGE_API_KEY` with `RERANK_PROVIDER=voyage`, or `PINECONE_API_KEY` (the default
   provider), is optional. Without a reranker key, results keep their retrieval order.
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are only needed for Google sign-in. For
   production, set a long random `AUTH_SESSION_SECRET` and `SESSION_COOKIE_SECURE=True`.
3. Enable the `vector` extension in the database (Supabase: Database → Extensions →
   vector). The app creates its tables on first start.
4. Build the frontend:
   ```bash
   cd frontend
   npm install
   npm run build
   cd ..
   ```
5. Start the server, which also serves the built frontend, then open
   http://localhost:8000:
   ```bash
   python -m uvicorn api.main:app
   ```
6. Load some reports:
   ```bash
   python scripts/ingest.py --limit 1000
   ```
   `--date-from YYYY-MM-DD` limits it to newer reports. Ingestion is idempotent, so
   running it twice does not duplicate anything. `--force` clears the index first.

Tests: `python -m pytest tests/ -q` for the backend and `npm test` in `frontend/`.
Deployment notes are in `DEPLOY.md`.

## How it was built

I built Humanitaria with [Claude Code](https://claude.com/claude-code), Anthropic's coding
agent, which wrote most of the code. My part was deciding what to build and checking that
it worked:

- **Product decisions.** I chose who it is for (M&E staff first, then analysts,
  researchers and journalists), what to build and in what order.
- **Architecture and technology choices.** I picked Supabase with pgvector, Gemini, Render
  and GitHub Actions, and kept hosting and the database on free tiers.
- **Quality evaluation.** I decided what counted as good enough and whether a change
  stayed. For retrieval there is a 30-query evaluation set with LLM-judged relevance
  labels: one round of changes raised nDCG@5 from 0.658 to 0.761. For reports, the bar was
  that every cited figure must appear in the report it cites. In one Yemen test, all 62
  did.
- **Live testing.** I used the deployed app myself, found problems and asked for fixes.

A 20-pass security review was part of the work. The summary is in
[docs/security-audit.md](docs/security-audit.md).

## Known limitations

- **Reranker.** The live app reranks with Voyage, billed per token, after Pinecone's free
  plan (500 requests a month) kept running out. If a rerank call fails, results keep their
  retrieval order, and reports then rank by that order with recency and source. On the
  30-query set, Voyage, title-aware Voyage and no reranking scored within noise of each
  other (nDCG@5 0.835-0.842); the set is too easy to separate them.
- **Free-tier hosting.** The Render instance sleeps when idle, so the first request can be
  slow. The Supabase database is capped at 500 MB, which is why the index keeps only 12
  months of reports and caps how many it keeps per country. Past that size the database
  would turn read-only, so an ingest does not start once it reaches 460 MB, and the admin
  panel shows the size.
- **ReliefWeb only, text only.** Report bodies are indexed. PDF attachments are skipped by
  default, so reports with no body text are left out: in December 2026 that was about a
  quarter of the year's reports, mostly infographics and maps. Global reports that
  ReliefWeb files under "World" are kept only for the latest months.
- **Embedding task type.** Embeddings go through Gemini's OpenAI-compatible endpoint, which
  has no separate query and document modes. This is a small quality trade-off.
- **Silver labels.** The retrieval evaluation set is labelled by an LLM, not by people, so
  the scores are useful for comparing changes, not as absolute numbers.

## Repository layout

```
api/          FastAPI app and routes (auth, chat, conversations, reports, admin)
rag/          embeddings, retrieval, chains, query processing, report generation
ingestion/    ReliefWeb client, parsing, chunking, storage, scheduling, retention
frontend/     Vue 3 app (src/), built into dist/
scripts/      CLI tools: ingest.py, eval_rag.py, build_eval_labels.py
tests/        pytest suite
docs/         security audit summary
```
