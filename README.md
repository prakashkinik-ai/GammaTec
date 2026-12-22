# Gamma Technical College: AI Agent Demo

A full-stack demo environment for showing an AI agent in a contact center.
It pairs a fictional community college website with a REST API that a
Webex Contact Center AI Agent calls during a live demo to look up student
records, open and update support tickets, and change a caller's phone number.

All data is synthetic and exists only for demos.

**Status:** demo, deployed on Railway as two services.

## What it shows

- **A believable public site:** seven pages (programs, admissions, financial aid,
  campus services and more) for a fictional college
- **An agent-ready API:** simple GET, POST and PATCH endpoints that an AI agent
  calls through HTTP actions mid-conversation
- **A live admin view:** `/admin` shows student records, a ticket board, summary
  stats and a log of API calls, so an audience can watch the agent's changes
  appear as they happen
- **A chat widget:** a floating helper on the public site with keyword-based
  canned answers (not AI-powered)

## Architecture

```
Caller ──▶ Contact center AI agent ──HTTP actions──▶ Backend API (Express)
                                                         │  in-memory demo data
Browser ──▶ Frontend (React + Vite) ── /admin ──────────▶┘  reset on restart
```

## Tech stack

| Part | Choice |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS, React Router |
| Backend | Node.js 18+, Express |
| Data | In-memory seed data, reset on every restart |
| Hosting | Railway (Nixpacks), one service per folder |

## Getting started

### Prerequisites

- Node.js 22 for the frontend (see `frontend/.nvmrc`), Node.js 18 or newer for the backend

### Run locally

```bash
npm run install:all

# Terminal 1: API on http://localhost:3000
cd backend && npm start

# Terminal 2: site on http://localhost:5173
cd frontend && npm run dev
```

The frontend calls `http://localhost:3000` unless `VITE_API_URL` is set.

## Configuration

| Service | Variable | Default | Purpose |
|---|---|---|---|
| Backend | `PORT` | `3000` | HTTP port (Railway sets this automatically) |
| Frontend | `VITE_API_URL` | `http://localhost:3000` | Backend URL, baked in at build time |

## API overview

`GET /` lists every endpoint. The main ones:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Uptime and record counts |
| GET | `/customers?name=…` or `?phone=…` | Find a student (partial name, any phone format) |
| GET | `/customers/:id` | One student with their ticket |
| PATCH | `/customers/:id/phone` | Change a phone number (kept in phone history) |
| GET | `/tickets`, `/tickets/:ticketId` | List or read tickets |
| GET | `/tickets/status/:status` | Filter tickets by status |
| POST | `/tickets` | Open a ticket |
| PATCH | `/tickets/:ticketId/status` | Change a ticket's status |
| POST | `/appointments`, `/callbacks` | Book an appointment or a callback |
| GET | `/stats` | Totals for the admin dashboard |

## Deployment (Railway)

1. Create two services from this repo, one with root directory `backend/`
   and one with `frontend/`. Each folder has its own `railway.toml`.
2. Deploy the backend and generate a domain for it.
3. On the frontend service, set `VITE_API_URL` to the backend's URL, then
   redeploy the frontend so the build picks it up.

## Project structure

```
├── backend/
│   ├── server.js        Express API and all endpoints
│   ├── data/seed.js     Synthetic demo data (see known issues)
│   └── railway.toml
├── frontend/
│   ├── src/pages/       Public pages and Admin.jsx
│   ├── src/components/  Navbar, Footer, chat widget
│   └── railway.toml
└── railway.toml         Shared Nixpacks setting
```

## Known issues

- `backend/server.js` loads `backend/data/seed.js`, which is not in the
  repository yet, so a fresh clone's backend won't start until it is added.
- `backend/routes/` and `backend/db/` are from an earlier SQLite version and
  are no longer used by `server.js`.
- The API has no authentication and allows all origins. That's fine for
  synthetic demo data; don't point it at real records.

## License

No license has been chosen yet. Until a `LICENSE` file is added, all rights are reserved.
