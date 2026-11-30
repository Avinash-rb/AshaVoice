# ASHA Voice · आशा वॉइस

A voice-first assistant that helps ASHA workers fill their visit records by talking.
The ASHA picks a household and a visit, then either answers questions the app asks aloud,
or talks normally with the family (with their consent) while the form fills itself.
The app flags danger signs, saves extra details to an emergency card, prints the report,
and adds the visit to her monthly incentive claim.

**No API keys.** The AI model runs in our own container (Ollama + Qwen 2.5 3B).

## Run it

```bash
docker compose up -d --build  # no keys or .env needed; first run downloads the model (~2 GB)
```

With an NVIDIA GPU (much faster):

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
```

Open http://localhost:8080 in **Chrome** (speech recognition needs Chrome or Edge).
The header shows "AI ready" once the model has loaded.

**Demo logins** (shown on the login screen in demo mode; each ASHA sees only her own households):

| ASHA ID | PIN | Name | Village |
|---|---|---|---|
| ASHA1001 | 1234 | Sunanda Jadhav | Shivni (main demo, 10 households) |
| ASHA1002 | 5678 | Lata Pawar | Kothali |

- Microphone access needs **HTTPS** or `localhost`. For a public link, put the app behind HTTPS,
  e.g. `cloudflared tunnel --url http://localhost:8080`.
- No microphone? In listen mode press **Play sample conversation**, or type lines in the box.
- **Reset demo data** is in the user menu (sidebar / avatar). Dates are rebuilt relative to today; logins are kept.
- Language: हिं / EN switch in the header and on the login screen. Questions are always spoken in Hindi.

## What's in it

| Screen | What it does |
|---|---|
| **Today** | Visits due / overdue / in progress, high-risk people first, quick register |
| **Patients** | Everyone in the ASHA's area: search by typing or by voice (fuzzy, finds "Sunitha" for "Sunita"), filter by pregnant / child / risk, register household or person (visits are scheduled automatically) |
| **Patient profile** | Current concerns, emergency card (blood group, notes), trends over visits (baby weight, BP, Hb…), every past visit with its answers and quotes, edit details (changing LMP / DOB reschedules visits) |
| **Visit: guided** | Asks each question aloud; a chime marks when to speak; uses up to 5 recognition guesses for short answers like "हाँ"; if not heard it first listens again quietly, then asks again, if unclear it explains how to answer ("हाँ या नहीं में बताइए", "जैसे ढाई किलो"); after 2 tries asks to tap; reads each answer back; say "दोबारा" to repeat, "छोड़ो" to skip, "पिछला" to go back (or the Previous button) |
| **Adaptive questions** | Follow-ups appear only when they apply: "since how many days?" after *not feeding*, "palms and soles yellow too?" after *jaundice*, "is the jaundice better?" if the **previous visit** found jaundice, "taking BP medicine?" if BP was high last time; fetal movement is asked only from 20 weeks |
| **Referral follow-up** | A visit with a *refer* danger sign automatically schedules a check-up for the next day (did they reach the facility? how is the patient now?), showing why it was created |
| **After the visit** | Read the advice aloud to the family (Hindi), or send a ready referral note on WhatsApp (share link, no API) |
| **Visit: listen** | With consent, fills the form live from the conversation; danger signs appear as they are said |
| **Review → Report** | Confirm every answer with its source words; printable report inside the app |
| **Records** | Every completed visit, searchable, filter by form / month / danger signs |
| **Analytics** | Visits per week, programme coverage, danger signs found, how answers were captured (rules / AI / typed), incentive by month, high-risk list, activity log. Every chart has a table view |
| **Incentives** | Earned vs in-progress claim items with progress, and every visit completed this month |

## Demo path (about 2 minutes)

1. Log in as **ASHA1001** → Today → **Baby of Uma · Newborn visit Day 14** → Start
2. *Listen to our conversation* → record the family's "हाँ" (or tick the box) → Start listening
3. Talk in Hindi, or press **Play sample conversation**. Fields fill in live, each with the words it came from.
   Danger signs (not feeding, fever 100.4°F, 64 breaths/min) turn red.
4. **End conversation** → the app asks the questions nobody mentioned (spoken, with re-prompts)
5. **Review** → correct anything → **Confirm & submit**
6. **Report** (print / PDF), the patient's profile (history + trends), **Incentives** (the visit appears
   under "Visits completed this month"; newborn care pays when all 6 visits are done) and **Analytics**

## Production basics

- **Login:** ASHA ID + PIN (PBKDF2-hashed), session tokens stored hashed, 7-day expiry, lock after 5 wrong PINs.
  Every record is scoped to its ASHA; other people's records return 404.
- **Audit log** of logins, visits started/completed, registrations, edits.
- **Migrations:** Alembic (`api/migrations`), run automatically on start.
  New migration: `docker compose run --rm -v ./api:/srv api alembic revision --autogenerate -m "change"`.
- **Validation** on every input (dates, phone numbers, PIN format, field values); readable error messages.
- **Web server:** security headers (CSP, `Permissions-Policy: microphone=(self)`, no framing), gzip, cached hashed assets; the API container runs as a non-root user.
- `DEMO_MODE=false` hides demo logins and disables demo reset.

## Architecture

Four containers started by one `docker compose up`. The browser handles speech; everything else,
including the AI model, runs on our own machine.

```mermaid
flowchart TB
    asha(["ASHA worker and family"])

    subgraph browser["Chrome browser (phone or laptop)"]
        speech["Speech in and out (Web Speech API, Hindi)<br/>recognition + spoken questions, read-back, advice"]
        ui["React + TypeScript app<br/>guided Q&A, listen mode, review, records, analytics"]
    end

    gspeech["Google speech service<br/>(built into Chrome, no key)"]
    wa["WhatsApp<br/>(share link, no API)"]

    subgraph compose["Docker Compose: one command, no API keys"]
        web["web: nginx<br/>serves the app, proxies /api, security headers"]
        subgraph apibox["api: FastAPI (Python)"]
            routers["Routers<br/>auth, visits, patients, records, reports, analytics"]
            engine["Engine (rules, no AI)<br/>parser, scan, danger rules,<br/>adaptive questions, scheduler, claims"]
            llm["AI extraction<br/>JSON schema + quote guards"]
            forms[/"Form templates (JSON)<br/>ANC, HBNC, referral follow-up"/]
        end
        db[("db: PostgreSQL 16<br/>visits, answers + quotes (JSONB), audit log")]
        ollama["ollama: Qwen 2.5 3B<br/>local model, GPU optional"]
    end

    asha <-- "talks / hears" --> speech
    speech <-. "audio / text" .-> gspeech
    speech <-- "Hindi text" --> ui
    ui -. "referral note" .-> wa
    ui -- "HTTPS or localhost:8080" --> web
    web -- "/api" --> routers
    routers --> engine
    routers --> llm
    routers -- "SQLAlchemy, Alembic" --> db
    engine --- forms
    llm -- "/api/chat" --> ollama

    classDef outside fill:#f4f4f4,stroke:#999,stroke-dasharray: 4 3,color:#333
    class gspeech,wa outside
```

**What happens to what's said** (listen mode). Guided mode runs the same steps for one answer: the rules
first, and the AI only when the rules can't read it.

```mermaid
flowchart TB
    said["Family speaks<br/>'कल से दूध नहीं पी रहा'"] --> text["Hindi text<br/>(in pieces of ~220<br/>characters or 20 s)"]
    text --> rules["Rules<br/>yes/no, numbers,<br/>days, choices"]
    text --> ai["Local AI<br/>fills the gaps"]
    ai --> guard{"Guards:<br/>quote really said?<br/>about this field?<br/>number in quote?"}
    guard -- no --> drop["Dropped"]
    guard -- yes --> merge["Merge<br/>rules win; disagreement<br/>flagged 'check'"]
    rules --> merge
    merge --> field["Form field<br/>+ exact quote"]
    field --> danger["Danger signs<br/>(fixed rules)"]
    field --> next["Next questions<br/>(answers + last visit)"]
    danger --> review["ASHA reviews<br/>and confirms"]
    next --> review
    review --> out["Report, referral<br/>follow-up, incentive claim"]
```

## How it works

| Part | What it does |
|---|---|
| `api/form_templates/*.json` | Each report type is data: fields, Hindi questions, follow-up conditions, danger rules, visit schedule, incentive rule, sample conversation. A new report type is a new file. |
| `api/app/engine/parser.py` | Rules-first answers: हाँ/नहीं, number words, ढाई/डेढ़/साढ़े/सवा, "99… नहीं, 100.4", "2 किलो 600 ग्राम", "150 बाय 95". No AI needed for most guided answers. |
| `api/app/llm/` | The local model fills fields from conversation text, forced into a JSON schema. Every value must come with a quote that really is in the transcript; numbers must appear in their quote; disagreements with the rules are flagged "check". |
| `api/app/engine/rules.py` | Danger alerts are fixed rules from the template, never an AI judgement. |
| `api/app/engine/scheduler.py` | Due visits from date of birth (HBNC days 3–42) and LMP (ANC). |
| `api/app/engine/claims.py` | Monthly incentive claim from completed visits (amounts are placeholders). |
| `web/` | React app: Today list, household, guided mode, listen mode, review, claims. Browser speech recognition + speech synthesis. |

## Accuracy (measured)

Listen mode combines two readers: deterministic rules (`engine/scan.py`, keyword-scoped, clause by clause)
and the local AI (`llm/extract.py`, with guards). Rules win when they disagree; the field is flagged "check".

| Test set | Rules only | AI only | Combined | Made-up fields |
|---|---|---|---|---|
| 15 sentences the rules were **not** tuned on (first run) | 87% | 53% | **87%**, 0 wrong | 3 extra |
| Same 15 after fixing what they revealed | 100% | 60% | 100% | 0 |
| 22 tuning sentences | 96% | 65% | 100% | 0 |

The honest figure is the first row. Next step: record 30+ sentences from real speakers (different dialects)
into a new file and run `python -m tests.eval_extraction <file>.json` once, without tuning first.
On an RTX 3050 laptop GPU each piece of conversation takes 3–13 s, processed while the conversation continues.

## Tests

```bash
docker compose exec api pytest -q                       # parser, rules, hallucination guards
docker compose exec api python -m tests.eval_extraction # AI accuracy on tests/utterances.json
```

## Not real data

All households, names and incentive amounts are made up for the demo. Form fields and thresholds are drafts
and must be matched to the official state formats before any real use. See [PLAN.md](PLAN.md) for phases 2 and 3.
