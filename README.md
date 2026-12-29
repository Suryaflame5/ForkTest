# ForkTest

> **Don't just read the brief. Test its meaning.**

ForkTest is a requirements review instrument built by **Team NovyraX** (led by P. Suryanarayanan) for **CodePulse Hackathon 2026 · Round 3**.

Rather than summarizing a vague client message into confident-sounding guesses, ForkTest isolates the consequential ambiguities inside the text, generates competing interpretations with concrete test situations, compares what each reading changes across five implementation dimensions, ranks clarification questions using a visible formula, and requires human confirmation before anything becomes a confirmed requirement.

---

## Problem Being Solved

Freelancers and small product teams often receive project requests as short chat messages or emails. Checklists catch *missing* details (like deadline or payment method), yet miss half the problem: a sentence can be present and still mean two different products (for example, *"purchase products using their accounts"* or *"receive fast delivery"*). Assumptions stay invisible until rework starts.

ForkTest enforces one core rule:

> **The model proposes; deterministic code checks; a person decides.**

No AI-generated claim is automatically confirmed merely because a model emitted it.

---

## Main Capabilities (Round 2)

1. **Request intake & immutable source preservation** — paste any client request or load the clearly labelled illustrative example without login. Original text stays untouched as evidence.
2. **4-pass Gemini + Zod AI pipeline** — separate server-side operations for extraction, support assessment, interpretation fork generation, and specification retesting (with bounded 1-retry repair for malformed JSON).
3. **Exact substring Quote Gate & Risk Flags** — deterministic TypeScript checks every quote verbatim against the original request and computes character offsets (`[start..end]`). Quotes that do not match, or contain vague/hedged/conditional wording or unstated details, are held in **Needs your check**.
4. **Requirement Classification** — separates **Confirmed**, **Unclear**, **Missing**, **Rejected**, and **Needs your check** (with inline Accept / Edit / Reject human review).
5. **Interpretation Fork Engine** — generates 2–3 competing readings per consequential ambiguity (plus discarded contradictory readings in dashed grey), compares them across all 5 dimensions (*Screens and flow*, *Data stored*, *Actors and permissions*, *System behaviour*, *Acceptance check*), runs concrete test situations, and deterministically **merges duplicate/equivalent readings**.
6. **Missing Essentials Checklist** — checks 9 project categories (pages & screens, features, user roles, content, payment methods where applicable, integrations, deadlines, definition of done, constraints) without inventing requirements.
7. **Decision Prioritisation (`P = D + 2K + U`)** — ranks open decisions transparently where `D` = differing dimensions (0–5), `K` = other open decisions dependent on this one, and `U` = 1 (unclear) / 2 (missing). *Note: this is an initial prioritisation heuristic, not a scientifically validated metric.*
8. **Client Clarification & Specification Retest** — record a client reply, select a reading (or enter a custom answer), keep competing readings as rejected with reasons, recompute dependent priorities, surface follow-up forks, and reopen contradicted decisions without losing earlier evidence.
9. **Append-Only Decision History** — records previous state, new state, evidence, actor, and timestamp for every meaningful change.
10. **Editable Verified Brief & Export** — live 8-section brief separating **Confirmed Deliverables** from **To Be Confirmed**, with structured editor, raw Markdown editor, copy buttons (Brief, Questions, Checklist), and `.md` download.

---

## Architecture

```text
User Browser (Next.js / React / Tailwind — No login required)
   │
   ├── POST /api/analyze ──► Rate limiter + Zod input validation
   │                          ├── AI Call 1: Gemini Extract (JSON + Zod)
   │                          ├── Code: Exact Substring Quote Gate + offsets
   │                          ├── AI Call 2: Gemini Support Check (JSON + Zod)
   │                          ├── Code: Risk Flags + Support Gate
   │                          ├── AI Call 3: Gemini Fork Generator (JSON + Zod)
   │                          ├── Code: Consequence Comparator (diff / merge twins)
   │                          ├── Code: Prioritiser (P = D + 2K + U)
   │                          └── Code: 9-Category Missing Essentials Checklist
   │
   ├── POST /api/retest ───► AI Call 4: Targeted Retest (contradictions & follow-ups)
   │                          └── Code: Reconcile dependencies + append history
   │
   ├── GET  /api/sample ───► Clearly labelled illustrative sample (deterministic gates)
   ├── GET  /api/health ───► Reports AI & DB configuration status (booleans only)
   └── GET/PUT /api/sessions/[id] ──► Supabase PostgreSQL (server-only key + hashed token)
```

---

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide icons
- **Backend:** Next.js server-side API routes
- **AI / Validation:** Google Gemini API (`@google/genai`), Zod v4 structured output validation
- **Deterministic Engine:** Pure TypeScript modules under `src/lib/engine/`
- **Database:** Supabase PostgreSQL schema & migration in `supabase/migrations/0001_init_forktest.sql` (isolated server adapter; falls back transparently to browser storage when unconfigured)
- **Testing:** Vitest
- **Hosting & Source Control:** Vercel & GitHub

---

## Local Installation

```bash
git clone https://github.com/suryaflame5/ForkTest.git
cd ForkTest
npm install
cp .env.example .env.local
```

Configure environment variables in `.env.local`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash

# Optional dedicated Supabase project for ForkTest (do NOT reuse other projects)
SUPABASE_URL=https://your-forktest-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here
```

Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000`.

---

## Database Setup & Migrations

ForkTest uses a dedicated Supabase PostgreSQL project with:
- `analysis_sessions` (stores SHA-256 hash of a per-session 256-bit secret token)
- `original_requests` (trigger-enforced **immutable** text)
- `requirements`
- `interpretation_forks`
- `readings`
- `client_decisions`
- `decision_history` (trigger-enforced **append-only**)

Row Level Security (RLS) is enabled on every table with no unrestricted public policies. All reads and writes go through Next.js server routes after verifying the caller's session token.

Apply `supabase/migrations/0001_init_forktest.sql` via Supabase SQL Editor or CLI against your dedicated ForkTest project.

> **Important:** When `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are not configured, ForkTest runs with its isolated browser-storage persistence adapter (`localStorage`) and honestly displays **"Browser storage"** in the UI rather than pretending database persistence is active.

---

## Development & Test Commands

```bash
npm run dev         # Start local dev server
npm run lint        # Run ESLint
npm run typecheck   # Run TypeScript check (tsc --noEmit)
npm test            # Run Vitest unit & integration suite
npm run build       # Production Next.js build
```

---

## Illustrative Sample Workflow

1. Click **Load illustrative example** on the intake screen.
2. The request *"Build an e-commerce website where customers can purchase products using their accounts and receive fast delivery."* opens in the **Analysis** tab with underlined verbatim phrases and exact character offsets.
3. Review `CLM-05` under **Needs your check** (demonstrates why an exact quote is not proof — the quote confirms purchases, not email confirmations).
4. Open **Interpretation Forks** to compare **FRK-01 (Account at checkout, `P = 10`)** across all 5 dimensions (`5/5 differ`) and **FRK-02 (Fast delivery, `P = 7`)**.
5. On `FRK-01`, fill the demo reply (`Reading B` — `"guest checkout is fine"`) and click **Approve decision & retest**.
6. Observe Reading A become **Rejected**, **FRK-03 (How a guest tracks an order)** appear as a follow-up fork, **Decisions & History** append the records, and **Verified Brief** update.
7. Edit checklist items or Markdown, then copy or export `.md`.

---

## Round 3 · Implemented

1. **Reply-to-resolve** — paste a free-text client reply; ForkTest ranks likely open decisions using conservative keyword overlap. The reviewer chooses a reading or records a custom answer and explicitly approves each match. Nothing is auto-confirmed.
2. **Change-impact check** — compare a later client message with approved decisions. An explicit change/negation cue and a topic match are required. Previous and new evidence are shown; a decision is reopened only after reviewer action.
3. **Acceptance scenarios** — generate Given / When / Then checks from resolved forks and answered missing items. Unresolved assumptions are excluded. Custom answers receive a generic scenario that must be reviewed.

**Important limitation:** Round 3 matching is deterministic and conservative, not semantic reasoning. It can miss implicit contradictions and may still surface false positives. Match scores are visible and human review remains mandatory.

A GitHub Actions quality workflow now runs lint, TypeScript, Vitest, and a production build on pushes and pull requests. Its build uses a placeholder Gemini key and does not call Gemini.

---

## Known Limitations

- The product is intended for single-message English web/app project requests without login.
- Client replies are recorded by the reviewer as text evidence; ForkTest cannot independently verify who authored the pasted reply.
- `P = D + 2K + U` is an initial heuristic prioritisation formula, not a scientifically validated metric.
- Live AI analysis requires a valid server-side `GEMINI_API_KEY`; without it, the app clearly informs the user and provides the labelled illustrative sample mode.
- Rate limiting uses an in-memory sliding window per serverless instance (suitable for hackathon MVP scale).
- When Supabase credentials are omitted, sessions persist in the user's browser rather than PostgreSQL.

---

## AI Usage Disclosure

- **In product:** ForkTest uses the Google Gemini API (`@google/genai`) server-side with Zod validation for requirement extraction, support assessment, interpretation fork generation, and targeted specification retesting.
- **In development:** AI coding assistance was used to implement, test, and document the Round 2 application under the team's direction and Round 1 proposal specification. Team NovyraX is responsible for the final architecture, logic, and verification.
