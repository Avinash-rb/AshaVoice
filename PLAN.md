# ASHA Voice Assistant — Build Plan

A voice-first web app that helps ASHA workers fill their records by talking. The ASHA picks a household and a visit, then either answers questions the app asks or simply talks with the family (with consent). The app fills the official form, flags danger signs, saves extra details for emergencies, and adds the visit to her monthly incentive claim.

All AI runs in our own containers, with no outside APIs and no keys in the code.

---

## 0. Summary

| Phase | When | Goal |
|---|---|---|
| **1. Core: one visit, start to finish** | Round 2, due 29 Nov | Newborn visit (HBNC) + pregnancy visit (ANC) by voice, live form filling, danger alerts, printed report, incentive claim. Deployed with a live link. |
| **2. Full life cycle** | 30 Nov – 8 Dec | Young child visits (HBYC), birth record that schedules visits, emergency card, Marathi, offline data entry, ANM view, accuracy testing. |
| **3. Deaths, meetings, offline speech** | 9 – 13 Dec (finale) | Death record + verbal autopsy with doctor review, VHND / committee meetings, speech-to-text in our own container, PHC/district dashboard, privacy hardening. |

**Fixed constraints**
- No secret keys in the code. The only secret is the Postgres password, kept in a `.env` file that is never committed (`.env.example` is committed).
- Everything runs with `docker compose up`.
- The live link must work until 2 Dec and must be **HTTPS**, because browsers only allow microphone access on HTTPS (or `localhost`).
- Round 2 deliverables: code, live link, public video walkthrough, idea deck.

**Check before starting**
- [ ] Does the hackathon's Docker template allow a multi-service `docker-compose.yml`? If it requires a specific structure, adapt the layout below to it.
- [ ] Read the Round 2 problem statement and confirm this idea fits it.
- [ ] Pick a target state (it decides form fields, incentive amounts and language). Suggested: Maharashtra (Marathi + Hindi). Phase 1 runs in Hindi only.

---

## 1. Architecture

```
 Phone / laptop browser (Chrome)                 docker compose
 ┌──────────────────────────────┐   HTTPS   ┌──────────────────────────────────────┐
 │ React web app                │ ────────▶ │ web     nginx: serves app, proxies /api│
 │  • Today's due visits        │           │ api     FastAPI (Python)              │
 │  • Household → visit → Start │           │          • template engine            │
 │  • Guided mode / Listen mode │           │          • answer parser (rules)      │
 │  • Review & confirm          │           │          • extraction (calls ollama)  │
 │  • Report, incentive claim   │           │          • scheduler, reports, claims │
 │ Speech: Chrome speech        │           │ ollama  qwen2.5:3b, JSON-schema output│
 │  recognition + speechSynthesis│          │ db      postgres:16 (+ pg_trgm)       │
 └──────────────────────────────┘           └──────────────────────────────────────┘
```

### Repository layout

```
wispr-hack/
├─ docker-compose.yml
├─ .env.example                 # POSTGRES_PASSWORD=change-me, OLLAMA_MODEL=qwen2.5:3b
├─ api/
│  ├─ Dockerfile
│  ├─ requirements.txt          # fastapi, uvicorn, sqlalchemy, psycopg, alembic, httpx, pydantic
│  ├─ alembic/                  # database migrations
│  ├─ app/
│  │  ├─ main.py
│  │  ├─ db.py  models.py  schemas.py
│  │  ├─ routers/               # today, households, visits, extract, reports, claims
│  │  ├─ engine/
│  │  │  ├─ templates.py        # load + validate templates
│  │  │  ├─ rules.py            # evaluate ask_if / danger rules
│  │  │  ├─ scheduler.py        # create due visits from dob / lmp
│  │  │  └─ parser.py           # rules-first answer parsing (yes/no, numbers, units)
│  │  ├─ llm/
│  │  │  ├─ client.py           # Ollama HTTP client
│  │  │  ├─ schema.py           # template fields → JSON schema
│  │  │  └─ extract.py          # prompt, call, quote check, merge
│  │  ├─ reports/               # printable HTML layouts per template
│  │  └─ seed.py                # demo ASHA, village, households
│  ├─ form_templates/           # hbnc_visit.json, anc_visit.json, hbyc_visit.json, ...
│  └─ tests/
│     ├─ test_parser.py
│     └─ eval_extraction.py     # accuracy on test utterances
├─ web/
│  ├─ Dockerfile                # build with Vite, serve with nginx
│  ├─ nginx.conf                # / → app, /api → api:8000
│  └─ src/
│     ├─ screens/               # Today, Household, VisitStart, Visit, Review, Report, Claims
│     ├─ voice/                 # stt.ts (speech recognition), tts.ts
│     └─ api.ts
└─ ollama/
   └─ entrypoint.sh             # start server, pull model if missing
```

### docker-compose.yml (outline)

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_DB: asha
      POSTGRES_USER: asha
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U asha"], interval: 5s, retries: 10 }

  ollama:
    image: ollama/ollama:latest
    entrypoint: ["/bin/sh", "/entrypoint.sh"]   # serve, then `ollama pull $OLLAMA_MODEL` if missing
    environment: { OLLAMA_MODEL: "${OLLAMA_MODEL}" }
    volumes: [ollama:/root/.ollama, ./ollama/entrypoint.sh:/entrypoint.sh]

  api:
    build: ./api
    environment:
      DATABASE_URL: postgresql+psycopg://asha:${POSTGRES_PASSWORD}@db:5432/asha
      OLLAMA_URL: http://ollama:11434
      OLLAMA_MODEL: ${OLLAMA_MODEL}
    depends_on: { db: { condition: service_healthy }, ollama: { condition: service_started } }
    # on start: alembic upgrade head && python -m app.seed && uvicorn app.main:app

  web:
    build: ./web
    ports: ["8080:80"]
    depends_on: [api]

volumes: { pgdata: {}, ollama: {} }
```

---

## 2. Core concepts

### 2.1 Forms are data: the template format

Every report type is one JSON file. One engine runs all of them, so a new report type is a new file, not new screens.

```json
{
  "id": "hbnc_visit",
  "version": 1,
  "title": { "en": "Newborn home visit", "hi": "नवजात शिशु गृह भ्रमण" },
  "subject": "child",
  "schedule": { "anchor": "dob", "offsets_days": [3, 7, 14, 21, 28, 42] },
  "incentive": { "code": "HBNC", "when": "all_scheduled_done" },
  "fields": [
    {
      "key": "weight_kg", "type": "number", "unit": "kg", "min": 0.5, "max": 8,
      "describe": "Baby's weight in kilograms",
      "q": { "hi": "बच्चे का वज़न कितना है?" }
    },
    {
      "key": "feeding_well", "type": "yesno",
      "describe": "Is the baby breastfeeding well",
      "q": { "hi": "क्या बच्चा ठीक से दूध पी रहा है?" }
    },
    { "key": "fever", "type": "yesno", "describe": "Baby has fever", "q": { "hi": "क्या बच्चे को बुखार है?" } },
    {
      "key": "fever_days", "type": "number", "unit": "days",
      "ask_if": { "field": "fever", "op": "==", "value": true },
      "describe": "Number of days with fever",
      "q": { "hi": "कितने दिन से बुखार है?" }
    },
    {
      "key": "breaths_per_min", "type": "number", "min": 10, "max": 120,
      "describe": "Breaths counted in one minute",
      "q": { "hi": "एक मिनट तक बच्चे की साँस गिनिए। कितनी हुईं?" }
    }
  ],
  "danger": [
    { "id": "not_feeding",  "severity": "refer", "when": { "field": "feeding_well", "op": "==", "value": false },
      "msg": { "en": "Not feeding well: refer to the health centre today", "hi": "..." } },
    { "id": "fast_breathing", "severity": "refer", "when": { "field": "breaths_per_min", "op": ">=", "value": 60 },
      "msg": { "en": "Fast breathing: refer", "hi": "..." } },
    { "id": "low_weight", "severity": "watch", "when": { "field": "weight_kg", "op": "<", "value": 2.5 },
      "msg": { "en": "Low birth weight: extra visits", "hi": "..." } }
  ],
  "report": { "layout": "hbnc_v1.html" }
}
```

**Field types:** `yesno`, `number` (with `unit`, `min`, `max`), `choice` (options with spoken synonyms), `date`, `text`.

**Rule format** (used by `ask_if` and `danger`; evaluated by the same small function in Python and TypeScript, never with `eval`):
- Leaf: `{ "field": "x", "op": "==" | "!=" | ">" | ">=" | "<" | "<=" | "in" | "present" | "missing", "value": ... }`
- Combine: `{ "all": [ ... ] }`, `{ "any": [ ... ] }`

**Content source:** field lists, questions and danger signs must be copied from the official formats and guidelines (HBNC/HBYC formats, the state ANC register, the ASHA training modules). The example above is a draft.

### 2.2 Database (Postgres)

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE ashas        (id SERIAL PRIMARY KEY, name TEXT, village TEXT, state TEXT, pin_hash TEXT);
CREATE TABLE households   (id SERIAL PRIMARY KEY, asha_id INT REFERENCES ashas, village TEXT,
                           head_name TEXT, phone TEXT);
CREATE TABLE beneficiaries(id SERIAL PRIMARY KEY, household_id INT REFERENCES households,
                           kind TEXT CHECK (kind IN ('woman','child')),
                           name TEXT, dob DATE, lmp DATE, edd DATE,
                           mother_id INT REFERENCES beneficiaries,
                           emergency_card JSONB NOT NULL DEFAULT '{}');
CREATE INDEX ON beneficiaries USING gin (name gin_trgm_ops);   -- fuzzy name search

CREATE TABLE form_templates(id TEXT, version INT, definition JSONB NOT NULL, PRIMARY KEY (id, version));

CREATE TABLE visits (
  id SERIAL PRIMARY KEY,
  beneficiary_id INT REFERENCES beneficiaries,
  template_id TEXT, template_version INT,
  due_date DATE, done_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending',     -- pending | in_progress | done | missed
  mode TEXT,                                  -- guided | listen
  consent BOOLEAN,
  answers  JSONB NOT NULL DEFAULT '{}',       -- {"weight_kg": 2.8, "feeding_well": true}
  evidence JSONB NOT NULL DEFAULT '{}',       -- {"weight_kg": "vajan 2.8 kilo"}
  alerts   JSONB NOT NULL DEFAULT '[]',
  extra_notes JSONB NOT NULL DEFAULT '[]',    -- things said that fit no field
  transcript TEXT
);
CREATE INDEX ON visits (due_date, status);

CREATE TABLE incentive_rates(state TEXT, code TEXT, amount NUMERIC, description TEXT,
                             PRIMARY KEY (state, code));
```

Phase 3 adds `deaths`, `va_interviews`, `meetings`, `audit_log`.

### 2.3 Scheduler

- New child (from seed or birth record) → pending HBNC visits at dob + 3/7/14/21/28/42 days and HBYC visits at 3/6/9/12/15 months.
- New pregnancy with `lmp` → `edd = lmp + 280 days`, plus pending ANC visits per the state schedule.
- A pending visit more than N days past due shows as `missed` (calculated when read, no background job needed).

### 2.4 Answer handling: rules first, AI second

1. **Parser (`engine/parser.py`)** handles most short answers instantly:
   - yes/no: haan, ha, ji, ho, hoy / nahi, na, nako
   - numbers: digits, Hindi number words, and fractions (dedh = 1.5, dhai = 2.5, saadhe X = X + 0.5, sawa X = X + 0.25, paune X = X − 0.25)
   - units: kilo, gram, din, hafta, mahina
   - choice synonyms from the template
2. **AI extraction (`llm/extract.py`)** is used only when the parser fails, and for listen mode:
   - Build a JSON schema from the template's fields. Every field is `{value, quote}` and may be null.
   - Prompt: *fill only what was clearly said; null if not mentioned; if the speaker corrects themselves, use the last value; give the exact quote.*
   - Call Ollama `/api/chat` with `format: <schema>`, `temperature: 0`.
   - **Hallucination guard:** throw away any value whose quote is not actually in the transcript, or that is outside the field's min/max.
3. **The ASHA confirms every field** on the review screen. Nothing is submitted by the AI on its own.

---

## 3. Phase 1 — Core (Round 2, due 29 Nov)

### Goal
A judge opens the link on Chrome, picks "Uma's baby, day-14 visit," and watches the newborn form fill itself from a spoken Hindi conversation. A danger sign turns red, the report prints, and the incentive claim updates.

### In scope
- Templates: **HBNC visit** (main), **ANC visit** (second, gives the high-blood-pressure alert)
- Today's due list, household page, visit start (mode + consent)
- Guided mode and listen mode, review and confirm, danger alerts
- Printable report, monthly claim page
- Seeded demo data, deployment, video, deck

### Out of scope for Phase 1
HBYC, birth/death records, meetings, offline mode, Marathi, login.

### API endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/today` | Due and overdue visits for the demo ASHA |
| GET | `/api/households/{id}` | Household with members and their visits |
| GET | `/api/templates/{id}` | Template definition (the app renders questions from it) |
| POST | `/api/visits/{id}/start` | `{mode, consent}` → status `in_progress` |
| POST | `/api/visits/{id}/answer` | `{field, text}` → parsed value (parser, then AI fallback) + next question |
| POST | `/api/visits/{id}/chunk` | `{text}` (new transcript piece) → newly filled fields with quotes |
| POST | `/api/visits/{id}/complete` | Confirmed answers → alerts, status `done`, claim lines |
| GET | `/api/visits/{id}/report` | Printable HTML report |
| GET | `/api/claims?month=YYYY-MM` | Completed visits × rates, plus pending items blocking payment |

### Frontend screens
1. **Today:** cards like "Uma's baby · Newborn visit day 14 · due today"; overdue in amber.
2. **Household:** members, past visits, alerts.
3. **Visit start:** choose *Ask me questions* or *Listen to our conversation*; for listen mode, a consent step (the family says "haan", saved as `consent = true`).
4. **Visit:**
   - Guided: app speaks the question (`speechSynthesis`, hi-IN), listens (Chrome speech recognition, hi-IN), shows the parsed answer, moves on; skips fields already filled; respects `ask_if`.
   - Listen: continuous recognition (restart automatically when it stops); every ~25 s or ~300 characters send a chunk to `/chunk`; fields on screen fill in live with their quotes. On "End," any empty fields switch to guided questions.
5. **Review:** every field with its value and quote; tap to edit; red / amber alert banners with "Refer" and "Call ANM" buttons.
6. **Report:** printable official layout (browser print → PDF).
7. **Claims:** this month's completed items, amounts, and "pending" items (e.g., "Day-28 visit needed to complete HBNC").

### Seed data
1 ASHA, 1 village, 6 households:
- Uma's baby: born 14 days ago → HBNC day-14 **due today** (main demo)
- Rekha's baby: born 3 days ago → HBNC day-3 due today
- Sunita: 7 months pregnant → ANC due (role-play gives BP 150/95 → alert)
- Meena: 3 months pregnant → ANC due tomorrow
- 2 households with completed past visits, so the claim page has history

Illustrative incentive amounts in `incentive_rates`, clearly labelled as placeholders.

### Task list (owner: A = frontend/voice, B = backend/AI/infra, C = content/demo)

| # | Task | Owner | Est. |
|---|---|---|---|
| 1 | Compose skeleton (db, ollama, api, web), `.env.example`, health endpoint, model pull script | B | 1 h |
| 2 | Models, Alembic migration, seed script | B | 1 h |
| 3 | HBNC + ANC templates: fields, Hindi questions, danger rules (from official formats) | C | 2 h |
| 4 | Engine: template loader, rule evaluator, scheduler, parser + tests | B | 2 h |
| 5 | AI extraction: schema builder, prompt, quote check, merge; `/answer` and `/chunk` | B | 1.5 h |
| 6 | Web app shell: Today, Household, Visit start | A | 2 h |
| 7 | Guided mode (speech in/out loop) | A | 2 h |
| 8 | Listen mode (continuous recognition, chunking, live fill) | A | 2 h |
| 9 | Review screen, alerts, complete | A | 1.5 h |
| 10 | Report layouts + claims page | C/B | 1.5 h |
| 11 | 20 test utterances with expected answers; run `eval_extraction.py` | C | 1 h |
| 12 | Deploy with HTTPS, test on a real Android phone | B | 1 h |
| 13 | Video (2–3 min) and idea deck | C | 2 h |

Solo: same order; cut from the list below as needed.

### If running late, cut in this order
1. ANC template (keep HBNC only)
2. AI fallback in guided mode (parser only)
3. Claim "pending" logic (show completed only)
4. Fancy report layout (plain printable table)

**Never cut:** listen mode with live filling, danger alert, review screen. That's the demo.

### Deployment (live link until 2 Dec, HTTPS)
Needs a machine that runs Docker Compose with ~8 GB RAM (Ollama 3B + Postgres).
1. **Free cloud VM** (e.g., Oracle Cloud Always Free ARM, or Azure for Students credit) → `docker compose up -d` → HTTPS via a Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:8080`) or Caddy with a domain.
2. **Fallback: your laptop** running compose + Cloudflare quick tunnel. The laptop must stay on and awake until 2 Dec, and the URL changes if the tunnel restarts.

Check after deploy: open the link on an Android phone in Chrome, allow the mic, run one full visit.

### Phase 1 done when
- [ ] `git clone` + `cp .env.example .env` + `docker compose up` works on a clean machine
- [ ] Today list shows the seeded visits
- [ ] Guided mode completes an HBNC visit with spoken Hindi answers
- [ ] A 1-minute role-play in listen mode fills at least 6 fields, each with a correct quote
- [ ] "Doodh nahi pee raha" produces the red referral alert
- [ ] A self-correction ("200… nahi, 250") ends up as the corrected value
- [ ] Report prints; claim page updates after the visit
- [ ] Extraction accuracy on the 20 test utterances is measured and written in the deck
- [ ] Live HTTPS link works on a phone

### Video script (2–3 min)
1. **Problem (20 s):** an ASHA keeps more than 10 paper registers; late or rejected claims cut her income; records are copied twice.
2. **Demo (90 s):** open today's list → Uma's baby → listen mode → two people role-play in Hindi → fields fill live → "baby isn't feeding" turns red → review → print → claim updates.
3. **How (30 s):** forms are templates; AI runs in our own containers, no outside API; every field has its source quote; the ASHA confirms everything.
4. **Next (20 s):** birth → newborn → child visits, verbal autopsy, meetings, offline speech.

### Deck outline
1. Problem: the ASHA's paperwork burden and claim delays
2. Who: ~10 lakh ASHAs; one mother and child followed from pregnancy to 15 months
3. Solution: talk, and the form fills itself
4. Demo screenshots
5. How it works: templates, rules-first parsing, local AI, evidence quotes, human confirmation
6. Why voice: low literacy, hands busy during a visit, local languages
7. Trust and safety: consent, no diagnosis, rule-based alerts from official guidelines, data stays in our system
8. Accuracy number from the test set
9. Roadmap: Phases 2 and 3
10. Team

---

## 4. Phase 2 — Full life cycle (30 Nov – 8 Dec)

### Goal
One mother, one record, from pregnancy to the child's 15th month, in Hindi and Marathi, usable when the network drops.

### Features
1. **Templates:** HBYC visit, birth record, delivery outcome; ANC completed per the state schedule.
2. **Birth record links everything:** saving it creates the child, links the mother, closes the pregnancy's ANC visits, and schedules all HBNC and HBYC visits.
3. **High-risk pregnancy flags** (rules, from guidelines): e.g., age under 18 or over 35, previous C-section, high BP, severe anaemia. Thresholds to be checked against official guidance.
4. **Emergency card:** extra details from conversations (blood group, past complications, family phone, nearest facility, transport problems) shown in one tap; buttons for 108 (ambulance) and 102 (transport for pregnant women).
5. **Marathi:** questions in every template, `mr-IN` speech recognition, parser words.
6. **Pre-recorded question audio** for Hindi and Marathi, because phone voices are often missing or poor for Marathi.
7. **Voice household search:** "Sunita ke ghar" → `pg_trgm` fuzzy match on names.
8. **Offline data entry:** service worker + IndexedDB (Dexie) + sync queue. When offline, guided mode falls back to tap answers (Chrome speech recognition needs the internet until Phase 3).
9. **Incentive engine:** rates per state, rules like "HBNC paid only when all visits are done," printable claim form, "what's blocking payment" list.
10. **ANM view:** alerts and overdue visits across the ASHAs she supervises.
11. **Simple login:** ASHA and ANM PINs (no outside login service).
12. **Accuracy work:** grow the test set to ~100 utterances (Hindi, Marathi, code-mixed, self-corrections); compare `qwen2.5:3b` with a Gemma model of similar size; pick the better one and report numbers.

### Phase 2 done when
- [ ] A birth record creates the child and the full visit schedule automatically
- [ ] An HBYC visit runs in Marathi
- [ ] A visit entered offline syncs when the network returns
- [ ] The ANM view lists all red alerts
- [ ] Accuracy on ~100 utterances is measured for two models

---

## 5. Phase 3 — Deaths, meetings, offline speech (9 – 13 Dec, finale)

### Goal
Cover the hardest records (deaths and meetings) and remove the last outside dependency (Google speech recognition).

### Features
1. **Death record + verbal autopsy:**
   - Death report template (who, when, where, age, sex).
   - Verbal autopsy interview built from a subset of the **WHO 2022 VA questionnaire** (start with the adult section; neonatal and child later).
   - Gentle flow: condolence opening, "we can stop any time," skip option, slower pace.
   - Map answers to the questionnaire's indicator codes; suggest the 3 most likely causes with InterVA-5 (openVA project; check which version reads the 2022 questionnaire), with an AI-written narrative summary alongside.
   - **Doctor review queue:** a doctor confirms or changes the cause. Labelled everywhere as "public health data, not a death certificate."
2. **VHND and committee meetings:**
   - Attendance by voice ("Sunita, Rekha, Meena aaye") matched to the village list, or a checklist.
   - Record the meeting → process in pieces → decisions, action items, owner, due date → printable minutes.
   - VHND services checklist (vaccinations given, pregnancy check-ups done).
3. **Speech-to-text in our own container:** an `asr` service in compose (faster-whisper, or AI4Bharat's Indian-language models). The app records audio and sends chunks; audio is deleted after transcription. This makes "no data leaves our system" fully true and enables voice offline on a local server.
4. **PHC / district dashboard:** visits due vs done, alerts by village, verbal autopsy causes by area (e.g., "Village X: 4 adult deaths with breathlessness this month").
5. **Privacy and safety:** consent records per visit, role-based access, encrypted backups, audit log, retention rules; written against India's Digital Personal Data Protection Act, 2023.
6. **Roadmap only (don't claim it):** exports in the formats government systems use (e.g., the RCH portal).

### Finale demo
Pregnancy visit with a BP alert → birth record → newborn visit by conversation → claim updates → verbal autopsy role-play in mixed Marathi and Hindi → cause report waiting for doctor review → district dashboard.

---

## 6. Risks and how we handle them

| Risk | Handling |
|---|---|
| Speech recognition errors in dialects | Show the transcript and quote for every field; the ASHA confirms; tap-to-edit |
| AI fills in things nobody said | Quote check against the transcript, min/max checks, null by default |
| Medical liability | No diagnosis; danger signs are fixed rules from official guidelines; referral advice only |
| Consent for recording | Spoken consent saved per visit; guided mode always available instead |
| Chrome speech sends audio to Google (Phases 1–2) | State it openly; Phase 3 moves speech into our own container |
| Slow AI on a CPU server | Rules handle most answers; listen mode processes pieces during the conversation |
| Live link going down before 2 Dec | Cloud VM preferred over laptop; check the link daily |
| Form fields and incentive amounts vary by state | All of it lives in templates and the rates table, not in code |
| Grief during verbal autopsy | Gentle script, skip and stop options, trained human present |

## 7. Open questions
- Does the Docker template accept this compose layout?
- What exactly does the Round 2 problem statement ask for?
- Target state and languages?
- Team size and who owns A / B / C?
- Statistics used in the deck (e.g., share of medically certified deaths) must be checked against their original sources before use.
