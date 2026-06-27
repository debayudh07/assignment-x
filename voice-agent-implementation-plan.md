# Voice Agent Implementation Plan
### Build a Conversational Voice Agent with Live Monitoring & Warm Transfer
**Stack: Python 3.11 + FastAPI (Backend) · Next.js 14 App Router (Frontend) · LiveKit Agents · Twilio**

---

## Table of Contents
1. [Architecture Overview](#1-architecture-overview)
2. [Project Structure](#2-project-structure)
3. [Skills & Libraries Reference](#3-skills--libraries-reference)
4. [Phase-by-Phase Implementation Plan](#4-phase-by-phase-implementation-plan)
   - Phase 0 — Scaffolding & Config
   - Phase 1 — LiveKit Room Service + Call Bootstrap
   - Phase 2 — Agent Core (STT → LLM → TTS Pipeline)
   - Phase 3 — Appointment Booking Tools
   - Phase 4 — Warm Transfer via Twilio
   - Phase 5 — Real-Time Monitoring Event Bus
   - Phase 6 — Next.js Frontend: Caller UI
   - Phase 7 — Next.js Frontend: Monitoring Dashboard
   - Phase 8 — Post-Call Summary
   - Phase 9 — Tests, README & Demo Prep
5. [Data Flow Diagrams](#5-data-flow-diagrams)
6. [Environment Variables Reference](#6-environment-variables-reference)
7. [Key Implementation Details & Gotchas](#7-key-implementation-details--gotchas)
8. [Implementation Order Summary](#8-implementation-order-summary)

---

## 1. Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                      CALLER / BROWSER                            │
│          (WebRTC via LiveKit JS SDK embedded in Next.js)         │
└───────────────────────────┬──────────────────────────────────────┘
                            │ WebRTC audio tracks
                            ▼
┌──────────────────────────────────────────────────────────────────┐
│                    LIVEKIT CLOUD                                  │
│        (Room management, SIP trunk, data channels,               │
│         webhook dispatch)                                        │
└──────┬───────────────────────────────────────┬───────────────────┘
       │ Agent SDK (Python, WebSocket)          │ Webhooks (HTTP POST)
       ▼                                        ▼
┌────────────────────────────────┐   ┌──────────────────────────────┐
│  BACKEND — FastAPI + Uvicorn   │   │  NEXT.JS 14 (App Router)     │
│  (Python 3.11)                 │◄──│  /call     — caller UI       │
│                                │   │  /monitor  — watcher UI      │
│  ┌──────────────────────────┐  │   └──────────────────────────────┘
│  │  FastAPI HTTP Server     │  │           ▲
│  │  • /api/calls            │  │           │ REST + WebSocket
│  │  • /api/rooms/token      │  │           │ (python-socketio)
│  │  • /api/appointments     │  │           │
│  │  • /api/twilio/*         │  │           │
│  │  • /ws  (Socket.IO)      │◄─┼───────────┘
│  └──────────────────────────┘  │
│                                │
│  ┌──────────────────────────┐  │
│  │  LiveKit Agent Worker    │  │    ┌─────────────────┐
│  │  (separate process,      │  │    │  TWILIO          │
│  │   livekit-agents SDK)    │  │    │  (Dial-out,      │
│  │                          │  │────│   TwiML,         │
│  │  STT: Deepgram           │  │    │   conference     │
│  │  LLM: OpenAI / Groq      │  │    │   bridge)        │
│  │  TTS: ElevenLabs         │  │    └─────────────────┘
│  │  Tools: book, transfer   │  │
│  └──────────────────────────┘  │    ┌─────────────────┐
│                                │    │  SQLite DB       │
│  ┌──────────────────────────┐  │────│  (aiosqlite)     │
│  │  Event Bridge            │  │    │  appointments    │
│  │  (asyncio Queue)         │  │    │  call_sessions   │
│  │  Agent → FastAPI         │  │    └─────────────────┘
│  │  → Socket.IO → Frontend  │  │
│  └──────────────────────────┘  │
└────────────────────────────────┘
```

**Key Design Decisions:**
- **Backend:** Python 3.11 + FastAPI + Uvicorn. The `livekit-agents` Python SDK is the canonical/most mature one — all official LiveKit agent examples use Python. FastAPI is chosen for its native `async`/`await` support, Pydantic models, and clean OpenAPI docs generation.
- **Frontend:** Next.js 14 (App Router) + TypeScript + Tailwind CSS using `@livekit/components-react`.
- **Real-time events:** `python-socketio` with `AsyncServer` mounted on FastAPI via ASGI. Frontend uses `socket.io-client`.
- **Agent ↔ FastAPI IPC:** Shared `asyncio.Queue` when running in-process (recommended), or Redis pub/sub when running agent as a separate process.
- **Database:** `aiosqlite` for fully async SQLite — no ORM overhead, clean SQL.
- **Warm transfer:** Twilio REST API via `twilio` Python SDK + TwiML conference bridge.

---

## 2. Project Structure

```
voice-agent/
│
├── backend/                          # Python 3.11 — FastAPI + LiveKit Agent
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                   # FastAPI app factory, Socket.IO mount, lifespan
│   │   ├── config.py                 # Pydantic BaseSettings — reads from .env
│   │   │
│   │   ├── livekit/
│   │   │   ├── __init__.py
│   │   │   ├── room_service.py       # LiveKit RoomServiceClient wrapper (create, token, delete)
│   │   │   ├── agent_runner.py       # Spawns/stops livekit-agents worker subprocess
│   │   │   └── webhook_handler.py    # Verifies + parses LiveKit webhook events
│   │   │
│   │   ├── agent/
│   │   │   ├── __init__.py
│   │   │   ├── agent.py              # VoicePipelineAgent entrypoint (the worker)
│   │   │   ├── prompts.py            # System prompt strings (main, transfer summary)
│   │   │   └── state_manager.py      # AgentState enum + transitions, asyncio.Event gates
│   │   │
│   │   ├── tools/
│   │   │   ├── __init__.py
│   │   │   ├── check_availability.py # @llm.ai_callable — query DB for slot conflicts
│   │   │   ├── book_appointment.py   # @llm.ai_callable — insert appointment, emit event
│   │   │   └── warm_transfer.py      # @llm.ai_callable — trigger Twilio dial-out flow
│   │   │
│   │   ├── twilio/
│   │   │   ├── __init__.py
│   │   │   ├── client.py             # twilio.Client singleton
│   │   │   ├── call_manager.py       # initiateTransfer, conference bridge, accept/decline
│   │   │   └── twiml_builder.py      # TwiML response helpers (VoiceResponse, Gather, Say)
│   │   │
│   │   ├── db/
│   │   │   ├── __init__.py
│   │   │   ├── database.py           # aiosqlite connection pool, migrations on startup
│   │   │   ├── appointments.py       # Async CRUD: appointments table
│   │   │   └── call_sessions.py      # Async CRUD: call_sessions table
│   │   │
│   │   ├── monitoring/
│   │   │   ├── __init__.py
│   │   │   └── event_bus.py          # asyncio.Queue + Socket.IO emit helpers
│   │   │
│   │   ├── summary/
│   │   │   ├── __init__.py
│   │   │   └── summary_service.py    # LLM call for post-call summary generation
│   │   │
│   │   └── routers/
│   │       ├── __init__.py
│   │       ├── calls.py              # POST /api/calls, GET /api/calls/{id}
│   │       ├── rooms.py              # GET /api/rooms/token
│   │       ├── appointments.py       # GET /api/appointments, GET /api/appointments/{id}
│   │       └── twilio.py             # POST /api/twilio/voice, /api/twilio/decision, /api/twilio/status
│   │
│   ├── tests/
│   │   ├── test_tools.py             # Unit tests for booking tools (mock DB)
│   │   ├── test_room_service.py      # Unit tests for LiveKit token generation
│   │   └── test_summary.py           # Unit tests for summary prompt building
│   │
│   ├── pyproject.toml                # Project metadata + deps (managed by uv or pip)
│   ├── requirements.txt              # Pinned production deps
│   ├── requirements-dev.txt          # pytest, httpx, pytest-asyncio
│   └── .env.example
│
├── frontend/                         # Next.js 14 — App Router + TypeScript + Tailwind
│   ├── app/
│   │   ├── layout.tsx                # Root layout, font config, global providers
│   │   ├── page.tsx                  # Landing — links to /call and /monitor
│   │   ├── call/
│   │   │   └── page.tsx              # Caller UI page
│   │   └── monitor/
│   │       └── page.tsx              # Watcher dashboard page
│   │
│   ├── components/
│   │   ├── CallRoom.tsx              # LiveKitRoom wrapper, audio, waveform
│   │   ├── AgentStateWidget.tsx      # Animated pill: LISTENING / THINKING / SPEAKING
│   │   ├── TranscriptPane.tsx        # Auto-scrolling live transcript
│   │   ├── BookingDataPanel.tsx      # Field-by-field collected data panel
│   │   ├── CallStatusBar.tsx         # Status stepper: connected → transferring → ended
│   │   ├── TakeOverButton.tsx        # Take over / hand back control
│   │   └── PostCallSummary.tsx       # Summary card shown after call ends
│   │
│   ├── hooks/
│   │   ├── useSocket.ts              # Socket.IO client singleton, connect on mount
│   │   ├── useTranscript.ts          # Subscribe to transcript events → TranscriptEntry[]
│   │   └── useAgentState.ts          # Subscribe to state/action/booking/status events
│   │
│   ├── lib/
│   │   ├── api.ts                    # Typed fetch helpers for all backend REST calls
│   │   └── types.ts                  # Shared TS types (mirrors Python Pydantic models)
│   │
│   ├── next.config.ts
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   └── package.json
│
├── .env.example                      # Root-level combined env example
└── README.md
```

---

## 3. Skills & Libraries Reference

### Backend (Python)

| Phase | Library / Tool | Purpose | Install |
|---|---|---|---|
| 0 | **`pydantic-settings`** | Typed env config via `BaseSettings` | `pip install pydantic-settings` |
| 0 | **`uvicorn[standard]`** | ASGI server with WebSocket support | `pip install uvicorn[standard]` |
| 1 | **`livekit`** | Python server SDK — `RoomServiceClient`, `AccessToken` | `pip install livekit` |
| 1–2 | **`livekit-agents`** | Agent framework — `VoicePipelineAgent`, `JobContext`, `WorkerOptions` | `pip install livekit-agents` |
| 2 | **`livekit-plugins-deepgram`** | STT plugin | `pip install livekit-plugins-deepgram` |
| 2 | **`livekit-plugins-openai`** | LLM + TTS (OpenAI) plugin | `pip install livekit-plugins-openai` |
| 2 | **`livekit-plugins-elevenlabs`** | TTS plugin (higher quality voice) | `pip install livekit-plugins-elevenlabs` |
| 2 | **`livekit-plugins-silero`** | VAD (Voice Activity Detection) | `pip install livekit-plugins-silero` |
| 3 | **`aiosqlite`** | Async SQLite — appointments + sessions | `pip install aiosqlite` |
| 4 | **`twilio`** | Dial-out, TwiML, conference bridge | `pip install twilio` |
| 5 | **`python-socketio[asyncio_client]`** | Async Socket.IO server mounted on FastAPI | `pip install python-socketio` |
| 8 | **`openai`** | Direct OpenAI SDK for summary LLM call | `pip install openai` |
| 9 | **`pytest-asyncio`**, **`httpx`** | Async test runner + FastAPI test client | `pip install pytest-asyncio httpx` |

### Frontend (Next.js / TypeScript)

| Phase | Library / Tool | Purpose | Install |
|---|---|---|---|
| 0 | **Next.js 14** | App Router, SSR, React Server Components | `npx create-next-app@latest` |
| 6–7 | **`@livekit/components-react`** | `LiveKitRoom`, `useLocalParticipant`, `RoomAudioRenderer` | `npm i @livekit/components-react` |
| 6–7 | **`@livekit/client`** | LiveKit browser SDK | `npm i @livekit/client` |
| 5–7 | **`socket.io-client`** | Socket.IO client for monitoring events | `npm i socket.io-client` |
| 6–7 | **Tailwind CSS** | Utility-first styling | bundled with `create-next-app` |
| 6 | **`lucide-react`** | Icon library (mic, phone, loader) | `npm i lucide-react` |

---

## 4. Phase-by-Phase Implementation Plan

---

### Phase 0 — Scaffolding & Config

**Goal:** Runnable project skeletons; all dependencies installed; env validated on startup.

**Steps for coding agent:**

**Backend:**

1. Create `backend/pyproject.toml`:
   ```toml
   [project]
   name = "voice-agent-backend"
   version = "0.1.0"
   requires-python = ">=3.11"
   dependencies = [
     "fastapi>=0.111", "uvicorn[standard]>=0.29",
     "pydantic-settings>=2.2", "python-socketio>=5.11",
     "livekit>=0.13", "livekit-agents>=0.8",
     "livekit-plugins-deepgram>=0.6", "livekit-plugins-openai>=0.8",
     "livekit-plugins-elevenlabs>=0.3", "livekit-plugins-silero>=0.6",
     "aiosqlite>=0.20", "twilio>=9.0", "openai>=1.30",
   ]
   ```

2. Create `backend/app/config.py`:
   ```python
   from pydantic_settings import BaseSettings, SettingsConfigDict

   class Settings(BaseSettings):
       model_config = SettingsConfigDict(env_file=".env", extra="ignore")

       # LiveKit
       livekit_url: str
       livekit_api_key: str
       livekit_api_secret: str

       # LLM
       openai_api_key: str
       groq_api_key: str = ""          # optional Groq fallback

       # STT / TTS
       deepgram_api_key: str
       elevenlabs_api_key: str

       # Twilio
       twilio_account_sid: str
       twilio_auth_token: str
       twilio_phone_number: str
       human_agent_phone: str

       # App
       backend_url: str = "http://localhost:8000"   # public URL for Twilio callbacks
       database_path: str = "./data/voice_agent.db"
       cors_origins: list[str] = ["http://localhost:3000"]

   settings = Settings()
   ```

3. Create `backend/app/main.py` (bare FastAPI app):
   ```python
   from contextlib import asynccontextmanager
   from fastapi import FastAPI
   from fastapi.middleware.cors import CORSMiddleware
   import socketio

   from app.config import settings
   from app.db.database import init_db
   from app.monitoring.event_bus import sio          # Socket.IO AsyncServer
   from app.routers import calls, rooms, appointments, twilio as twilio_router

   @asynccontextmanager
   async def lifespan(app: FastAPI):
       await init_db()                               # run migrations
       yield

   fastapi_app = FastAPI(title="Voice Agent API", lifespan=lifespan)
   fastapi_app.add_middleware(CORSMiddleware,
       allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"])

   # Mount Socket.IO as sub-application at /ws
   socket_app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)

   fastapi_app.include_router(calls.router,        prefix="/api/calls")
   fastapi_app.include_router(rooms.router,        prefix="/api/rooms")
   fastapi_app.include_router(appointments.router, prefix="/api/appointments")
   fastapi_app.include_router(twilio_router.router, prefix="/api/twilio")
   ```

   Run with: `uvicorn app.main:socket_app --host 0.0.0.0 --port 8000 --reload`

4. Create `backend/.env.example` with all keys.

**Frontend:**

5. `npx create-next-app@latest frontend --typescript --tailwind --app --src-dir=false`
6. Install frontend deps: `npm i @livekit/components-react @livekit/client socket.io-client lucide-react`
7. Create `frontend/lib/types.ts` with shared TypeScript interfaces (mirrors Python Pydantic models)

**Deliverable:** `uvicorn app.main:socket_app --reload` starts; `GET /docs` shows Swagger UI; `npm run dev` starts Next.js on port 3000.

---

### Phase 1 — LiveKit Room Service + Call Bootstrap

**Goal:** Backend can create LiveKit rooms, generate participant tokens, and persist call sessions.

**Skill used:** `livekit` Python server SDK, `aiosqlite`

**Steps:**

1. **`app/db/database.py`** — init + migrations:
   ```python
   import aiosqlite
   from app.config import settings

   DB_PATH = settings.database_path

   CREATE_TABLES = """
   CREATE TABLE IF NOT EXISTS call_sessions (
       id          TEXT PRIMARY KEY,
       room_name   TEXT NOT NULL UNIQUE,
       status      TEXT NOT NULL DEFAULT 'active',   -- active | transferring | ended
       started_at  INTEGER NOT NULL,
       ended_at    INTEGER,
       summary     TEXT,
       transcript  TEXT DEFAULT '[]'                 -- JSON array of {role, text, ts}
   );

   CREATE TABLE IF NOT EXISTS appointments (
       id                  TEXT PRIMARY KEY,
       call_session_id     TEXT REFERENCES call_sessions(id),
       caller_name         TEXT,
       reason              TEXT,
       preferred_datetime  TEXT,
       contact_number      TEXT,
       confirmed           INTEGER DEFAULT 0,
       booking_ref         TEXT,
       created_at          INTEGER NOT NULL
   );
   """

   async def get_db() -> aiosqlite.Connection:
       db = await aiosqlite.connect(DB_PATH)
       db.row_factory = aiosqlite.Row
       await db.execute("PRAGMA journal_mode=WAL")
       return db

   async def init_db():
       async with await get_db() as db:
           await db.executescript(CREATE_TABLES)
           await db.commit()
   ```

2. **`app/livekit/room_service.py`**:
   ```python
   from livekit import api as lk_api
   from app.config import settings

   _room_svc = lk_api.RoomServiceClient(
       settings.livekit_url, settings.livekit_api_key, settings.livekit_api_secret
   )

   async def create_room(room_name: str) -> dict:
       room = await _room_svc.create_room(lk_api.CreateRoomRequest(name=room_name))
       return {"name": room.name, "sid": room.sid}

   def generate_token(room_name: str, identity: str, is_agent: bool = False) -> str:
       token = lk_api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
       token.with_identity(identity).with_name(identity)
       grants = lk_api.VideoGrants(
           room_join=True, room=room_name,
           can_publish=True, can_subscribe=True,
           agent=is_agent,
       )
       token.with_grants(grants)
       return token.to_jwt()

   async def delete_room(room_name: str):
       await _room_svc.delete_room(lk_api.DeleteRoomRequest(room=room_name))

   async def list_participants(room_name: str) -> list:
       resp = await _room_svc.list_participants(lk_api.ListParticipantsRequest(room=room_name))
       return list(resp.participants)
   ```

3. **`app/routers/rooms.py`**:
   ```python
   from fastapi import APIRouter, Query
   from app.livekit.room_service import generate_token
   from app.config import settings

   router = APIRouter()

   @router.get("/token")
   async def get_room_token(room: str = Query(...), identity: str = Query(...)):
       token = generate_token(room, identity)
       return {"token": token, "url": settings.livekit_url}
   ```

4. **`app/routers/calls.py`**:
   ```python
   import uuid, time
   from fastapi import APIRouter
   from pydantic import BaseModel
   from app.livekit.room_service import create_room, generate_token
   from app.livekit.agent_runner import spawn_agent
   from app.db.call_sessions import insert_session, get_session
   from app.config import settings

   router = APIRouter()

   class StartCallRequest(BaseModel):
       caller_name: str = "caller"

   @router.post("")
   async def start_call(body: StartCallRequest):
       session_id = str(uuid.uuid4())
       room_name = f"call-{session_id[:8]}"

       await create_room(room_name)
       await insert_session(session_id, room_name)
       token = generate_token(room_name, body.caller_name)

       # Spawn agent worker for this room
       spawn_agent(room_name, session_id)

       return {
           "callSessionId": session_id,
           "roomName": room_name,
           "token": token,
           "livekitUrl": settings.livekit_url,
       }

   @router.get("/{session_id}")
   async def get_call(session_id: str):
       return await get_session(session_id)
   ```

5. **`app/livekit/agent_runner.py`** — subprocess management:
   ```python
   import subprocess, sys, os
   from typing import Optional

   _agent_processes: dict[str, subprocess.Popen] = {}

   def spawn_agent(room_name: str, session_id: str):
       """Launch the agent worker as a subprocess for the given room."""
       env = {**os.environ, "AGENT_ROOM_NAME": room_name, "AGENT_SESSION_ID": session_id}
       proc = subprocess.Popen(
           [sys.executable, "-m", "app.agent.agent", "start",
            "--room", room_name, "--url", os.environ["LIVEKIT_URL"]],
           env=env,
       )
       _agent_processes[room_name] = proc

   def terminate_agent(room_name: str):
       proc = _agent_processes.pop(room_name, None)
       if proc:
           proc.terminate()

   def pause_agent(room_name: str):
       """Send SIGUSR1 to agent process — agent catches it to pause."""
       import signal
       proc = _agent_processes.get(room_name)
       if proc:
           proc.send_signal(signal.SIGUSR1)

   def resume_agent(room_name: str):
       """Send SIGUSR2 to agent process — agent catches it to resume."""
       import signal
       proc = _agent_processes.get(room_name)
       if proc:
           proc.send_signal(signal.SIGUSR2)
   ```

**Deliverable:** `POST /api/calls` returns token + room; LiveKit dashboard shows room created.

---

### Phase 2 — Agent Core (STT → LLM → TTS Pipeline)

**Goal:** Agent A joins a room and holds a full voice conversation using the LiveKit Agents pipeline.

**Skill used:** `livekit-agents`, `livekit-plugins-deepgram`, `livekit-plugins-openai`, `livekit-plugins-elevenlabs`, `livekit-plugins-silero`

**Steps:**

1. **`app/agent/prompts.py`**:
   ```python
   MAIN_SYSTEM_PROMPT = """
   You are Aria, a friendly and professional appointment scheduling assistant
   for MedCare Clinic.

   Your goals in order:
   1. Greet the caller warmly and ask how you can help.
   2. Collect the following information, one question at a time:
      - Full name
      - Reason for the appointment
      - Preferred date and time
      - Contact phone number
   3. Once you have all four details, call check_availability to verify the slot.
   4. If available, confirm the details back to the caller, then call book_appointment.
   5. Read the booking confirmation back to the caller with their booking reference.
   6. If the caller mentions billing, complaints, wants a refund, or explicitly asks
      to speak to a human — call warm_transfer with a brief reason.

   Rules:
   - Ask only ONE question at a time. Be patient and conversational.
   - If you did not hear something clearly, ask the caller to repeat.
   - Never make up availability. Always use check_availability first.
   - Keep responses concise — this is a voice call, not a chat.
   """

   TRANSFER_SUMMARY_PROMPT = """
   Summarize the following call in 2–3 spoken sentences for a human agent.
   Include: caller's name, reason for contact, and any key details collected.
   Be factual and brief — it will be read aloud over the phone.
   """

   POST_CALL_SUMMARY_PROMPT = """
   Summarize the following call transcript. Include:
   - Caller name and contact number
   - Reason for call
   - Appointment booked (date, time, booking reference) — or note if none was booked
   - Whether a transfer occurred and the outcome
   - Any unresolved issues or follow-up needed
   Keep the summary structured and under 150 words.
   """
   ```

2. **`app/agent/state_manager.py`**:
   ```python
   import asyncio
   from enum import Enum

   class AgentState(str, Enum):
       IDLE        = "idle"
       LISTENING   = "listening"
       THINKING    = "thinking"
       SPEAKING    = "speaking"
       TRANSFERRING = "transferring"
       PAUSED      = "paused"        # watcher takeover active
       ENDED       = "ended"

   class StateManager:
       def __init__(self, on_change=None):
           self.state = AgentState.IDLE
           self._on_change = on_change          # async callback → emit Socket.IO event
           self._pause_event = asyncio.Event()
           self._pause_event.set()              # not paused by default

       async def set(self, new_state: AgentState):
           self.state = new_state
           if self._on_change:
               await self._on_change(new_state)

       def pause(self):
           self._pause_event.clear()
           asyncio.create_task(self.set(AgentState.PAUSED))

       def resume(self):
           self._pause_event.set()
           asyncio.create_task(self.set(AgentState.LISTENING))

       async def wait_if_paused(self):
           """Agent awaits this before processing each LLM turn."""
           await self._pause_event.wait()
   ```

3. **`app/agent/agent.py`** — main agent entrypoint:
   ```python
   import asyncio, os, signal, json
   from livekit.agents import AutoSubscribe, JobContext, WorkerOptions, cli, llm
   from livekit.agents.voice_assistant import VoiceAssistant
   from livekit.plugins import deepgram, openai as lk_openai, elevenlabs, silero

   from app.agent.prompts import MAIN_SYSTEM_PROMPT
   from app.agent.state_manager import StateManager, AgentState
   from app.tools.check_availability import check_availability
   from app.tools.book_appointment import book_appointment
   from app.tools.warm_transfer import warm_transfer
   from app.monitoring.event_bus import post_event    # HTTP POST to FastAPI internal endpoint

   ROOM_NAME   = os.environ["AGENT_ROOM_NAME"]
   SESSION_ID  = os.environ["AGENT_SESSION_ID"]

   async def entrypoint(ctx: JobContext):
       await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)

       state_mgr = StateManager(
           on_change=lambda s: post_event("agent_state", {"state": s, "roomName": ROOM_NAME})
       )

       # --- SIGNAL HANDLERS for pause/resume (sent by FastAPI on takeover) ---
       def handle_pause(signum, frame):
           state_mgr.pause()
       def handle_resume(signum, frame):
           state_mgr.resume()
       signal.signal(signal.SIGUSR1, handle_pause)
       signal.signal(signal.SIGUSR2, handle_resume)

       # --- BUILD INITIAL CHAT CONTEXT ---
       initial_ctx = llm.ChatContext().append(
           role="system", text=MAIN_SYSTEM_PROMPT
       )

       # --- FUNCTION CONTEXT (tools) ---
       fnc_ctx = llm.FunctionContext()
       fnc_ctx.ai_callable(check_availability)
       fnc_ctx.ai_callable(book_appointment(SESSION_ID))    # factory — binds session_id
       fnc_ctx.ai_callable(warm_transfer(ROOM_NAME, SESSION_ID))

       # --- VOICE PIPELINE ---
       assistant = VoiceAssistant(
           vad=silero.VAD.load(),
           stt=deepgram.STT(model="nova-2"),
           llm=lk_openai.LLM(model="gpt-4o-mini"),
           tts=elevenlabs.TTS(voice_id="21m00Tcm4TlvDq8ikWAM"),  # Rachel
           chat_ctx=initial_ctx,
           fnc_ctx=fnc_ctx,
           interrupt_speech_duration=0.5,      # interrupt after 0.5s of user speech
           interrupt_min_words=2,
       )

       # --- EVENT HOOKS for monitoring ---
       @assistant.on("user_speech_committed")
       def on_user_speech(msg: llm.ChatMessage):
           asyncio.create_task(post_event("transcript", {
               "role": "user", "text": msg.content, "roomName": ROOM_NAME
           }))
           asyncio.create_task(state_mgr.set(AgentState.THINKING))

       @assistant.on("agent_speech_committed")
       def on_agent_speech(msg: llm.ChatMessage):
           asyncio.create_task(post_event("transcript", {
               "role": "agent", "text": msg.content, "roomName": ROOM_NAME
           }))

       @assistant.on("agent_started_speaking")
       def on_speaking(_):
           asyncio.create_task(state_mgr.set(AgentState.SPEAKING))

       @assistant.on("agent_stopped_speaking")
       def on_stopped(_):
           asyncio.create_task(state_mgr.set(AgentState.LISTENING))

       @assistant.on("function_calls_collected")
       def on_fn_calls(calls):
           if calls:
               asyncio.create_task(post_event("agent_action", {
                   "action": calls[0].function_info.name,
                   "roomName": ROOM_NAME,
               }))

       # --- START ---
       await state_mgr.set(AgentState.LISTENING)
       assistant.start(ctx.room)
       await assistant.say("Hello! I'm Aria, your appointment scheduling assistant. How can I help you today?", allow_interruptions=True)
       await asyncio.sleep(float("inf"))        # keep alive until room ends

   if __name__ == "__main__":
       cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
   ```

4. **`app/monitoring/event_bus.py`** — agent→FastAPI bridge via HTTP + Socket.IO emit:
   ```python
   import socketio
   import httpx

   sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")

   # Agent process calls this to push events to FastAPI
   async def post_event(event_type: str, data: dict):
       """Called from agent subprocess — sends event to FastAPI internal endpoint."""
       async with httpx.AsyncClient() as client:
           await client.post(
               "http://localhost:8000/internal/event",
               json={"type": event_type, "data": data}
           )

   # FastAPI internal endpoint receives and re-emits over Socket.IO
   # (registered in main.py)
   async def broadcast_event(event_type: str, data: dict, room_name: str):
       await sio.emit(event_type, data, room=f"room:{room_name}")
   ```

   Add to `main.py`:
   ```python
   @fastapi_app.post("/internal/event")
   async def internal_event(payload: dict):
       event_type = payload["type"]
       data = payload["data"]
       room_name = data.get("roomName", "")
       await broadcast_event(event_type, data, room_name)
       return {"ok": True}
   ```

   Socket.IO room join (in `main.py`):
   ```python
   @sio.event
   async def monitor_join(sid, room_name: str):
       await sio.enter_room(sid, f"room:{room_name}")

   @sio.event
   async def takeover_request(sid, room_name: str):
       await handle_takeover(sid, room_name)

   @sio.event
   async def takeover_end(sid, room_name: str):
       resume_agent(room_name)
       await sio.emit("agent_state", {"state": "listening", "roomName": room_name}, room=f"room:{room_name}")
   ```

**Deliverable:** Agent joins room; voice pipeline works; transcript events visible in backend logs.

---

### Phase 3 — Appointment Booking Tools

**Goal:** LLM can call tools to check slot availability and confirm bookings; data flows to monitoring.

**Skill used:** `livekit-agents` `@llm.ai_callable`, `aiosqlite`

**Steps:**

1. **`app/tools/check_availability.py`**:
   ```python
   from livekit.agents import llm
   from typing import Annotated
   import aiosqlite
   from app.config import settings

   @llm.ai_callable(description="Check if a specific date and time slot is available for booking")
   async def check_availability(
       preferred_datetime: Annotated[str, llm.TypeInfo(description="ISO 8601 datetime, e.g. 2025-03-15T10:00:00")],
   ) -> str:
       async with aiosqlite.connect(settings.database_path) as db:
           async with db.execute(
               "SELECT COUNT(*) FROM appointments WHERE preferred_datetime = ? AND confirmed = 1",
               (preferred_datetime,)
           ) as cur:
               (count,) = await cur.fetchone()
       if count == 0:
           return f"The slot at {preferred_datetime} is available. You can confirm this booking."
       else:
           return f"The slot at {preferred_datetime} is taken. Please suggest an alternative time."
   ```

2. **`app/tools/book_appointment.py`**:
   ```python
   import uuid, time
   from livekit.agents import llm
   from typing import Annotated
   import aiosqlite
   from app.config import settings
   from app.monitoring.event_bus import post_event

   def book_appointment(session_id: str):
       """Factory: returns a tool bound to a specific call session."""

       @llm.ai_callable(description="Book the appointment after the caller confirms all details")
       async def _book(
           caller_name:        Annotated[str, llm.TypeInfo(description="Caller's full name")],
           reason:             Annotated[str, llm.TypeInfo(description="Reason for the appointment")],
           preferred_datetime: Annotated[str, llm.TypeInfo(description="ISO 8601 datetime")],
           contact_number:     Annotated[str, llm.TypeInfo(description="Caller's contact phone number")],
       ) -> str:
           appt_id   = str(uuid.uuid4())
           booking_ref = f"BOOK-{appt_id[:6].upper()}"

           async with aiosqlite.connect(settings.database_path) as db:
               await db.execute(
                   """INSERT INTO appointments
                      (id, call_session_id, caller_name, reason, preferred_datetime,
                       contact_number, confirmed, booking_ref, created_at)
                      VALUES (?,?,?,?,?,?,1,?,?)""",
                   (appt_id, session_id, caller_name, reason, preferred_datetime,
                    contact_number, booking_ref, int(time.time()))
               )
               await db.commit()

           # Emit collected booking data to monitoring dashboard
           await post_event("booking_data", {
               "roomName": ...,        # injected from outer scope via closure
               "callerName": caller_name,
               "reason": reason,
               "preferredDatetime": preferred_datetime,
               "contactNumber": contact_number,
               "bookingRef": booking_ref,
           })

           return (f"Appointment confirmed! Booking reference: {booking_ref}. "
                   f"{caller_name} is booked for {preferred_datetime}.")

       return _book
   ```

   **Note on incremental field emission:** The LLM will naturally surface each field as it's collected. To emit fields one-by-one in real time, use the `agent_speech_committed` hook to parse the conversation and detect filled fields, emitting a `booking_field` event (`{field, value}`) to the monitoring dashboard for live panel updates.

3. **`app/db/appointments.py`** — CRUD helpers:
   ```python
   async def list_appointments() -> list[dict]: ...
   async def get_appointment(appt_id: str) -> dict | None: ...
   ```

4. **`app/routers/appointments.py`**:
   ```python
   @router.get("")
   async def list_all(): return await list_appointments()

   @router.get("/{appt_id}")
   async def get_one(appt_id: str): return await get_appointment(appt_id)
   ```

**Deliverable:** Full booking conversation works; appointment in SQLite; confirmation read back.

---

### Phase 4 — Warm Transfer via Twilio

**Goal:** Agent calls a human agent, speaks a summary, and bridges or returns based on their choice.

**Skill used:** `twilio` Python SDK, TwiML, FastAPI router

**Steps:**

1. **`app/twilio/client.py`**:
   ```python
   from twilio.rest import Client
   from app.config import settings

   twilio_client = Client(settings.twilio_account_sid, settings.twilio_auth_token)
   ```

2. **`app/tools/warm_transfer.py`**:
   ```python
   from livekit.agents import llm
   from typing import Annotated
   from app.twilio.call_manager import initiate_transfer
   from app.monitoring.event_bus import post_event

   def warm_transfer(room_name: str, session_id: str):

       @llm.ai_callable(description="Transfer the caller to a human agent for billing, complaints, or explicit human requests")
       async def _transfer(
           reason: Annotated[str, llm.TypeInfo(description="Brief reason for the transfer, e.g. billing dispute")]
       ) -> str:
           await post_event("call_status", {"status": "transferring", "roomName": room_name})
           await post_event("agent_action", {"action": "warm_transfer", "detail": reason, "roomName": room_name})
           asyncio.create_task(initiate_transfer(room_name, session_id, reason))
           return "I'm connecting you to a specialist now. Please hold."

       return _transfer
   ```

3. **`app/twilio/call_manager.py`** — core transfer logic:
   ```python
   import asyncio
   from app.twilio.client import twilio_client
   from app.config import settings
   from app.db.call_sessions import get_transcript
   from app.summary.summary_service import build_transfer_summary

   # In-memory map: session_id → {status, call_sid, conference_name}
   _active_transfers: dict[str, dict] = {}

   async def initiate_transfer(room_name: str, session_id: str, reason: str):
       transcript = await get_transcript(session_id)
       spoken_summary = await build_transfer_summary(transcript, reason)

       conf_name = f"transfer-{session_id[:8]}"
       _active_transfers[session_id] = {
           "status": "dialing",
           "conference": conf_name,
           "room_name": room_name,
           "summary": spoken_summary,
       }

       # Dial the human agent — Twilio fetches TwiML from /api/twilio/voice
       call = twilio_client.calls.create(
           to=settings.human_agent_phone,
           from_=settings.twilio_phone_number,
           url=f"{settings.backend_url}/api/twilio/voice?session={session_id}",
           status_callback=f"{settings.backend_url}/api/twilio/status",
           status_callback_method="POST",
       )
       _active_transfers[session_id]["call_sid"] = call.sid

   def get_transfer(session_id: str) -> dict | None:
       return _active_transfers.get(session_id)

   def set_transfer_status(session_id: str, status: str):
       if session_id in _active_transfers:
           _active_transfers[session_id]["status"] = status
   ```

4. **`app/routers/twilio.py`** — TwiML endpoints:
   ```python
   from fastapi import APIRouter, Request, Query
   from fastapi.responses import Response
   from twilio.twiml.voice_response import VoiceResponse, Gather
   from app.twilio.call_manager import get_transfer, set_transfer_status
   from app.monitoring.event_bus import broadcast_event

   router = APIRouter()

   @router.post("/voice")
   async def twilio_voice(session: str = Query(...)):
       """Human agent hears the call summary + press 1/2 prompt."""
       transfer = get_transfer(session)
       summary  = transfer["summary"] if transfer else "A caller needs assistance."

       vr = VoiceResponse()
       vr.say(summary, voice="Polly.Joanna")
       gather = Gather(num_digits=1, action=f"/api/twilio/decision?session={session}", method="POST")
       gather.say("Press 1 to accept this call. Press 2 to decline.")
       vr.append(gather)
       vr.say("We did not receive your input. Ending call.")
       return Response(content=str(vr), media_type="text/xml")

   @router.post("/decision")
   async def twilio_decision(request: Request, session: str = Query(...)):
       """Human presses 1 (accept) or 2 (decline)."""
       form = await request.form()
       digit = form.get("Digits", "")
       transfer = get_transfer(session)

       vr = VoiceResponse()
       if digit == "1" and transfer:
           # Bridge human agent into a Twilio conference
           # Caller will also be moved into same conference
           # (caller bridging requires LiveKit SIP or separate Twilio inbound call)
           conf_name = transfer["conference"]
           vr.say("Connecting you now.", voice="Polly.Joanna")
           vr.dial().conference(conf_name, start_conference_on_enter=True, end_conference_on_exit=True)
           set_transfer_status(session, "accepted")
           await broadcast_event("call_status", {"status": "transfer_accepted"}, transfer["room_name"])
       else:
           vr.say("Understood. We'll let the caller know you're unavailable.", voice="Polly.Joanna")
           vr.hangup()
           set_transfer_status(session, "declined")
           await broadcast_event("call_status", {"status": "transfer_declined"}, transfer.get("room_name", ""))
           # Signal agent to resume and inform caller
           from app.livekit.agent_runner import resume_agent
           resume_agent(transfer["room_name"])

       return Response(content=str(vr), media_type="text/xml")

   @router.post("/status")
   async def twilio_status(request: Request):
       """Twilio status callback — log call completion."""
       form = await request.form()
       # Log or update DB as needed
       return {"ok": True}
   ```

**Deliverable:** Transfer flow works end-to-end; human hears summary; both accept and decline paths function.

---

### Phase 5 — Real-Time Monitoring Event Bus

**Goal:** All agent events reliably reach the watcher's browser via Socket.IO; takeover fully wired.

**Skill used:** `python-socketio`, signal handling, LiveKit webhooks

**Steps:**

1. **LiveKit webhook handler** — `app/livekit/webhook_handler.py`:
   ```python
   from fastapi import APIRouter, Request, HTTPException
   from livekit.api import WebhookReceiver
   from app.config import settings
   from app.monitoring.event_bus import broadcast_event
   from app.livekit.agent_runner import terminate_agent
   from app.summary.summary_service import generate_summary
   from app.db.call_sessions import update_session_ended, get_transcript

   router = APIRouter()
   receiver = WebhookReceiver(settings.livekit_api_key, settings.livekit_api_secret)

   @router.post("/api/livekit/webhook")
   async def livekit_webhook(request: Request):
       body = await request.body()
       auth = request.headers.get("Authorization", "")
       try:
           event = receiver.receive(body.decode(), auth)
       except Exception:
           raise HTTPException(status_code=401, detail="Invalid webhook signature")

       if event.event == "room_finished":
           room_name   = event.room.name
           session_id  = room_name_to_session(room_name)   # lookup from DB
           transcript  = await get_transcript(session_id)
           summary     = await generate_summary(transcript)
           await update_session_ended(session_id, summary)
           terminate_agent(room_name)
           await broadcast_event("post_call_summary", {"summary": summary}, room_name)
           await broadcast_event("call_status", {"status": "ended"}, room_name)

       return {"ok": True}
   ```

2. **Complete Socket.IO event catalogue** (all defined in `main.py`):
   ```python
   # Client → Server
   @sio.event async def monitor_join(sid, data):      # data = {roomName}
   @sio.event async def takeover_request(sid, data):  # data = {roomName}
   @sio.event async def takeover_end(sid, data):      # data = {roomName}

   # Server → Client (via broadcast_event helper)
   # "transcript"       {role, text, timestamp, roomName}
   # "agent_state"      {state, roomName}
   # "agent_action"     {action, detail?, roomName}
   # "booking_data"     {callerName, reason, preferredDatetime, contactNumber, bookingRef, roomName}
   # "booking_field"    {field, value, roomName}         — incremental field fills
   # "call_status"      {status, roomName}               — connected|transferring|transfer_accepted|transfer_declined|ended
   # "takeover_granted" {watcherToken, livekitUrl, roomName}
   # "post_call_summary" {summary, roomName}
   ```

3. **Takeover handler** in `main.py`:
   ```python
   async def handle_takeover(sid: str, room_name: str):
       from app.livekit.room_service import generate_token
       from app.livekit.agent_runner import pause_agent
       from app.config import settings

       watcher_token = generate_token(room_name, "watcher-human", is_agent=False)
       pause_agent(room_name)
       await sio.emit("takeover_granted", {
           "watcherToken": watcher_token,
           "livekitUrl": settings.livekit_url,
           "roomName": room_name,
       }, room=sid)
       await broadcast_event("agent_state", {"state": "paused", "roomName": room_name}, room_name)
   ```

**Deliverable:** All events flow agent → FastAPI → Socket.IO → frontend in real time. Takeover works.

---

### Phase 6 — Next.js Frontend: Caller UI (`/call`)

**Goal:** Clean page for starting a voice call with Agent A; shows agent state live.

**Skill used:** `@livekit/components-react`, `socket.io-client`, `frontend-design` skill

**Design (from `frontend-design` skill):**
- Background: `#0A0E1A` (deep navy) — evokes a professional phone console
- Accent: `#22D3EE` (cyan) — active/live states, waveform fill
- Typography: `JetBrains Mono` for all live text (state labels, status), `Inter` for controls
- Signature element: An audio waveform ring that pulses around a phone icon. Ring radius oscillates with agent speech amplitude via Web Audio API analyser. Static when idle, slow blue pulse when listening, fast cyan pulse when speaking.
- Controls appear only on hover to keep the visual clean

**Steps:**

1. **`lib/api.ts`**:
   ```typescript
   const API = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:8000";

   export async function startCall(callerName = "caller") {
     const res = await fetch(`${API}/api/calls`, {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ caller_name: callerName }),
     });
     return res.json() as Promise<{ callSessionId: string; roomName: string; token: string; livekitUrl: string }>;
   }

   export async function getCallSession(id: string) {
     const res = await fetch(`${API}/api/calls/${id}`);
     return res.json();
   }
   ```

2. **`hooks/useSocket.ts`**:
   ```typescript
   import { useEffect, useRef } from "react";
   import { io, Socket } from "socket.io-client";

   let _socket: Socket | null = null;

   export function useSocket(): Socket | null {
     const ref = useRef<Socket | null>(null);
     useEffect(() => {
       if (!_socket) {
         _socket = io(process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:8000");
       }
       ref.current = _socket;
       return () => {};   // singleton — don't disconnect on unmount
     }, []);
     return ref.current;
   }
   ```

3. **`hooks/useAgentState.ts`**:
   ```typescript
   type AgentState = "idle"|"listening"|"thinking"|"speaking"|"transferring"|"paused"|"ended";

   export function useAgentState(roomName: string | null) {
     const socket = useSocket();
     const [state, setState] = useState<AgentState>("idle");
     const [action, setAction] = useState<string>("");
     const [callStatus, setCallStatus] = useState<string>("connecting");

     useEffect(() => {
       if (!socket || !roomName) return;
       socket.emit("monitor_join", { roomName });
       socket.on("agent_state",  (d) => setState(d.state));
       socket.on("agent_action", (d) => setAction(d.action));
       socket.on("call_status",  (d) => setCallStatus(d.status));
       return () => { socket.off("agent_state"); socket.off("agent_action"); socket.off("call_status"); };
     }, [socket, roomName]);

     return { state, action, callStatus };
   }
   ```

4. **`components/AgentStateWidget.tsx`**:
   ```tsx
   const STATE_CONFIG = {
     listening:    { label: "LISTENING",    color: "bg-green-500",  pulse: true  },
     thinking:     { label: "THINKING",     color: "bg-blue-500",   pulse: true  },
     speaking:     { label: "SPEAKING",     color: "bg-cyan-400",   pulse: false },
     transferring: { label: "TRANSFERRING", color: "bg-amber-500",  pulse: true  },
     paused:       { label: "PAUSED",       color: "bg-gray-500",   pulse: false },
     idle:         { label: "IDLE",         color: "bg-gray-700",   pulse: false },
   };
   // Renders pill badge with animated dot + label
   ```

5. **`components/CallRoom.tsx`**:
   ```tsx
   // Uses <LiveKitRoom token={token} serverUrl={livekitUrl}>
   //   <RoomAudioRenderer />           — plays remote audio tracks
   //   <AnimatedWaveform />            — Web Audio API ring visualizer
   //   <AgentStateWidget state={...} />
   //   hover-reveal controls: Mute toggle, End Call button
   // </LiveKitRoom>
   ```

6. **`app/call/page.tsx`** — state machine: `idle → connecting → connected → ended`

**Deliverable:** Caller page; voice works; waveform pulses; state badge updates live.

---

### Phase 7 — Next.js Frontend: Monitoring Dashboard (`/monitor`)

**Goal:** Watcher sees live transcript, agent state, booking data, call status; can take over; sees summary.

**Skill used:** `@livekit/components-react`, `socket.io-client`, `frontend-design` skill

**Design:**
- Same dark navy base; amber `#F59E0B` for live indicators (recording dot, active field highlights)
- Split layout: 60/40 left/right — transcript pane left, control panels right
- Header: room name + red pulsing dot when active, grey when ended
- Monospace font for transcript; regular Inter for panel labels
- Booking data panel: 4 cards, dimmed until field is filled, amber highlight on fill with brief scale animation

**Steps:**

1. **`hooks/useTranscript.ts`**:
   ```typescript
   export interface TranscriptEntry { id: number; role: "user"|"agent"; text: string; timestamp: number; }

   export function useTranscript(roomName: string | null): TranscriptEntry[] {
     const socket = useSocket();
     const [entries, setEntries] = useState<TranscriptEntry[]>([]);

     useEffect(() => {
       if (!socket || !roomName) return;
       socket.on("transcript", (d) => setEntries(prev => [...prev, { ...d, id: Date.now() }]));
       return () => { socket.off("transcript"); };
     }, [socket, roomName]);

     return entries;
   }
   ```

2. **`components/TranscriptPane.tsx`** — auto-scroll `div`, colored entries:
   - Agent lines: left-aligned, cyan text, "ARIA" label
   - User lines: right-aligned, white text, "CALLER" label
   - Timestamps in small grey monospace

3. **`components/BookingDataPanel.tsx`** — 4 field cards:
   ```tsx
   // Subscribe to "booking_field" events for incremental fills
   // Subscribe to "booking_data" for full fill on confirm
   // Each field: icon + label (Name, Reason, Date/Time, Contact)
   // Visual state: dimmed (#1E2535) → filled (#1A2A1A with amber border)
   ```

4. **`components/CallStatusBar.tsx`** — horizontal stepper:
   ```
   ● Connected  ──────  ◌ Transferring  ──────  ◌ Ended
   ```
   Steps light up as status progresses.

5. **`components/TakeOverButton.tsx`**:
   ```tsx
   // State: idle → requesting → active → handing_back
   // "Take Over" click → socket.emit("takeover_request", {roomName})
   // On "takeover_granted" → connect LiveKit room with watcherToken (publish mic)
   //   <LiveKitRoom> mounts dynamically with watcher token
   // "Hand Back" click → socket.emit("takeover_end", {roomName}) → unmount LiveKitRoom
   ```

6. **`components/PostCallSummary.tsx`**:
   ```tsx
   // Shown when callStatus === "ended"
   // White card on dark background:
   //   - "Call Summary" heading
   //   - Summary text paragraph
   //   - Appointment details card (if booked): ref, name, datetime, contact
   //   - Download / copy button
   ```

7. **`app/monitor/page.tsx`** — takes `?room=<roomName>` query param:
   ```tsx
   // Layout: Header | [TranscriptPane | {AgentStateWidget, BookingDataPanel, CallStatusBar, TakeOverButton}]
   // Conditionally renders PostCallSummary overlay when ended
   ```

**Deliverable:** Full monitoring dashboard; all panels live; takeover works; summary displays on end.

---

### Phase 8 — Post-Call Summary

**Goal:** Auto-generate a structured summary when a call ends; persist to DB; emit to frontend.

**Skill used:** `openai` Python SDK, `aiosqlite`

**Steps:**

1. **`app/summary/summary_service.py`**:
   ```python
   import json
   from openai import AsyncOpenAI
   from app.agent.prompts import POST_CALL_SUMMARY_PROMPT, TRANSFER_SUMMARY_PROMPT
   from app.config import settings

   _client = AsyncOpenAI(api_key=settings.openai_api_key)

   async def generate_summary(transcript: list[dict]) -> str:
       transcript_text = "\n".join(
           f"{e['role'].upper()}: {e['text']}" for e in transcript
       )
       resp = await _client.chat.completions.create(
           model="gpt-4o-mini",
           messages=[
               {"role": "system", "content": POST_CALL_SUMMARY_PROMPT},
               {"role": "user",   "content": transcript_text},
           ],
           max_tokens=300,
       )
       return resp.choices[0].message.content or ""

   async def build_transfer_summary(transcript: list[dict], reason: str) -> str:
       """Short spoken summary for the human agent receiving the transfer."""
       transcript_text = "\n".join(f"{e['role'].upper()}: {e['text']}" for e in transcript[-10:])
       resp = await _client.chat.completions.create(
           model="gpt-4o-mini",
           messages=[
               {"role": "system", "content": TRANSFER_SUMMARY_PROMPT},
               {"role": "user",   "content": f"Transfer reason: {reason}\n\nRecent conversation:\n{transcript_text}"},
           ],
           max_tokens=100,
       )
       return resp.choices[0].message.content or ""
   ```

2. **Transcript accumulation**: The agent process appends to a shared transcript list in memory and also writes each turn to `call_sessions.transcript` (JSON column) on every committed turn. `get_transcript(session_id)` reads this column.

3. **Trigger**: `room_finished` LiveKit webhook → `generate_summary()` → `update_session_ended()` → `broadcast_event("post_call_summary", ...)`.

**Deliverable:** Summary auto-generated and shown in dashboard within a few seconds of call end.

---

### Phase 9 — Tests, README & Demo Prep

**Goal:** Tested, well-documented, demo-ready.

**Skill used:** `pytest-asyncio`, `httpx`, `pytest`

**Steps:**

1. **`tests/test_tools.py`**:
   ```python
   # test check_availability: mock aiosqlite, verify available/unavailable return strings
   # test book_appointment: mock db insert, verify booking_ref format + return message
   # test warm_transfer: mock twilio_client.calls.create, verify called with correct params
   ```

2. **`tests/test_room_service.py`**:
   ```python
   # test generate_token: verify JWT decodes correctly, grants present
   # test create_room: mock RoomServiceClient, verify call params
   ```

3. **`tests/test_summary.py`**:
   ```python
   # test generate_summary: mock AsyncOpenAI, verify prompt shape and token limit
   # test build_transfer_summary: verify only last 10 transcript entries used
   ```

4. **Integration smoke test**:
   ```python
   # Using httpx.AsyncClient with FastAPI test app:
   # POST /api/calls → assert 200, fields present, room exists (mock LiveKit)
   # GET /api/rooms/token → assert JWT returned
   # GET /api/appointments → assert empty list
   ```

5. **`README.md`** sections:
   - **Prerequisites**: Python 3.11+, Node 18+, LiveKit account, Twilio trial, OpenAI key
   - **Setup**: clone → `pip install -r requirements.txt` → `cp .env.example .env` → fill values
   - **Twilio dev setup**: `ngrok http 8000` → set `BACKEND_URL` to ngrok URL
   - **Run backend**: `uvicorn app.main:socket_app --reload --port 8000`
   - **Run frontend**: `cd frontend && npm install && npm run dev`
   - **Architecture explanation** — component diagram prose
   - **Conversation flow** — step-by-step with example dialogue
   - **Booking flow** — tool call sequence
   - **Monitoring + takeover** — Socket.IO event sequence
   - **Warm transfer** — accept and decline paths
   - **Known limitations** — Twilio trial verified-numbers only; conference bridge requires public HTTPS

6. **Demo recording checklist**:
   - [ ] Full booking conversation: name → reason → date → contact → availability check → confirm
   - [ ] Monitoring dashboard updating live alongside call
   - [ ] Watcher clicks Take Over → watcher speaks → caller hears human voice
   - [ ] Warm transfer: agent says summary to human
   - [ ] Accept path: both connected in conference
   - [ ] Decline path: agent says "team unavailable"
   - [ ] Post-call summary auto-rendered in dashboard

---

## 5. Data Flow Diagrams

### Full Booking Flow

```
Caller speaks
    │
    ▼ (audio track)
LiveKit Room
    │
    ▼ (subscribed audio)
Agent Worker (Python)
    │
    ├─ Deepgram STT ──► transcript text
    │                       │
    │                       ▼
    │                 OpenAI GPT-4o-mini (LLM)
    │                       │
    │          ┌────────────┤
    │          │            │ function_call: check_availability
    │          │            ▼
    │          │       aiosqlite query → {available: true}
    │          │            │
    │          │            │ function_call: book_appointment
    │          │            ▼
    │          │       INSERT appointments → booking_ref
    │          │       post_event("booking_data") ──► FastAPI internal
    │          │                                          │
    │          │                                      Socket.IO emit
    │          │                                          │
    │          │                                      Browser (monitor)
    │          │            │
    │          └────── LLM text response: "You're booked! Ref: BOOK-A1B2C3"
    │                       │
    ▼                 ElevenLabs TTS
Agent speaks ◄── audio ────┘
```

### Warm Transfer Flow

```
Caller: "I need to speak to billing"
    │
    LLM detects intent → function_call: warm_transfer(reason="billing")
    │
    post_event("call_status", {status: "transferring"})
    │
    FastAPI: twilio_client.calls.create(to=HUMAN_AGENT_PHONE, url=/api/twilio/voice)
    │
    Agent says: "Please hold while I connect you..."
    │
    ┌─────────────────────────── Twilio dials human ───────────────────────────┐
    │                                                                          │
    │  GET /api/twilio/voice?session=<id>                                     │
    │  → TwiML: <Say> summary text </Say>                                     │
    │  → TwiML: <Gather> "Press 1 to accept, 2 to decline" </Gather>          │
    │                                                                          │
    │  POST /api/twilio/decision?session=<id>  Digits=1 (Accept)              │
    │  → TwiML: <Dial><Conference name="transfer-xxxx" /></Dial>               │
    │  → broadcast_event("call_status", {status: "transfer_accepted"})        │
    │                                                                          │
    │  POST /api/twilio/decision?session=<id>  Digits=2 (Decline)             │
    │  → TwiML: <Hangup />                                                    │
    │  → resume_agent(room_name)   ← signal SIGUSR2 to agent process          │
    │  → Agent resumes: "I'm sorry, our team isn't available right now..."    │
    └──────────────────────────────────────────────────────────────────────────┘
```

### Takeover Flow

```
Watcher browser
    │
    socket.emit("takeover_request", {roomName})
    │
    FastAPI (Socket.IO handler: takeover_request)
    │
    ├── generate_token(room_name, "watcher-human")
    ├── pause_agent(room_name)   ← sends SIGUSR1 to agent subprocess
    │
    socket.emit("takeover_granted", {watcherToken, livekitUrl})
    │
    Watcher browser
    │
    LiveKitRoom.connect(watcherToken) → publishes microphone track
    │
    Caller hears watcher's voice directly via LiveKit room
    │
    (Watcher clicks "Hand Back")
    │
    socket.emit("takeover_end", {roomName})
    │
    FastAPI: resume_agent(room_name)   ← sends SIGUSR2 to agent subprocess
    Agent resumes VoiceAssistant processing
    │
    Watcher unpublishes microphone
```

---

## 6. Environment Variables Reference

```bash
# ─── LiveKit ───────────────────────────────────────────────────
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=APIxxxxxxxxxxxxx
LIVEKIT_API_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# ─── LLM ───────────────────────────────────────────────────────
OPENAI_API_KEY=sk-proj-...
GROQ_API_KEY=gsk_...           # optional — for Groq fallback

# ─── STT ───────────────────────────────────────────────────────
DEEPGRAM_API_KEY=...

# ─── TTS ───────────────────────────────────────────────────────
ELEVENLABS_API_KEY=...

# ─── Twilio ────────────────────────────────────────────────────
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_PHONE_NUMBER=+1xxxxxxxxxx     # your Twilio number
HUMAN_AGENT_PHONE=+1xxxxxxxxxx       # human agent's verified number

# ─── App ───────────────────────────────────────────────────────
BACKEND_URL=http://localhost:8000    # must be public HTTPS for Twilio (use ngrok in dev)
DATABASE_PATH=./data/voice_agent.db

# ─── Frontend (Next.js .env.local) ─────────────────────────────
NEXT_PUBLIC_BACKEND_URL=http://localhost:8000
```

**Dev note — Twilio webhooks**: Run `ngrok http 8000` and set `BACKEND_URL` to the ngrok HTTPS URL before starting the backend. Twilio requires a public HTTPS endpoint.

---

## 7. Key Implementation Details & Gotchas

### Python livekit-agents SDK
- `livekit-agents` ≥ 0.8 uses `VoiceAssistant` (not `VoicePipelineAgent` — naming changed in 0.8+). Always check the installed version's docs.
- `@llm.ai_callable` decorator registers a Python function as an LLM tool. Tools receive typed arguments and return a string that the LLM uses to formulate its next response.
- The agent **must** run as a separate process (or worker) from FastAPI because LiveKit Agents has its own event loop and CLI entrypoint (`cli.run_app`). The subprocess approach with `spawn_agent` is correct.
- Use `AutoSubscribe.AUDIO_ONLY` in `ctx.connect()` — agent doesn't need video.

### Agent ↔ FastAPI IPC
- Agent process (subprocess) sends events to FastAPI via `httpx` HTTP POST to `/internal/event`.
- FastAPI receives and re-emits over Socket.IO. This is lightweight and avoids Redis dependency.
- For production, replace with Redis pub/sub (`aioredis`) for reliability.
- Pause/resume uses POSIX signals (SIGUSR1/SIGUSR2) — works on Linux/macOS. On Windows, use a file-based flag or named pipe instead.

### Socket.IO with FastAPI
- `python-socketio` mounts as an ASGI middleware wrapping FastAPI. The entry point is `socket_app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)`.
- Run uvicorn with `socket_app`, not `fastapi_app`, as the ASGI target.
- Frontend must connect to the same origin (`http://localhost:8000`). CORS must allow `http://localhost:3000`.

### Twilio Free Trial
- Can only call **verified numbers**. Register the human agent phone number in your Twilio console.
- TwiML endpoints must be HTTPS. Use ngrok: `ngrok http 8000`.
- Conference bridging: the caller's audio from LiveKit needs to be bridged into the Twilio conference. The cleanest implementation is to use LiveKit's SIP egress to dial into the same Twilio conference. Alternatively, for the demo, the caller can stay on LiveKit and the human is conferenced separately — then manually bridge by forwarding the LiveKit audio.

### SQLite Async Safety
- `aiosqlite` is safe with `async with aiosqlite.connect(...)` context managers.
- Use WAL mode: `await db.execute("PRAGMA journal_mode=WAL")` for concurrent reads.
- Wrap all write operations in explicit transactions: `async with db` + `await db.commit()`.

### Frontend Takeover Caveat
- When the watcher joins LiveKit as a publisher, **both** the agent and watcher are publishing audio. The agent must stop publishing (pause) when the watcher takes over, otherwise the caller hears both simultaneously.
- The SIGUSR1 signal causes the agent to call `assistant.stop()` (or mute its mic track). On SIGUSR2 it re-starts.

### VAD Tuning
- Silero VAD (`livekit-plugins-silero`) may have false positives in noisy environments. Tune `min_silence_duration_ms` and `speech_pad_ms` in the VAD config.
- `interrupt_speech_duration=0.5` and `interrupt_min_words=2` in `VoiceAssistant` prevent the agent from being interrupted by short utterances like "mm-hmm".

---

## 8. Implementation Order Summary

| # | Phase | Key Files Created | Complexity |
|---|---|---|---|
| 0 | Scaffold + Config | `pyproject.toml`, `config.py`, `main.py`, `frontend/` skeleton | Low |
| 1 | LiveKit + DB bootstrap | `room_service.py`, `agent_runner.py`, `database.py`, `routers/calls.py`, `routers/rooms.py` | Medium |
| 2 | Agent core (voice pipeline) | `agent.py`, `prompts.py`, `state_manager.py`, `event_bus.py` | High |
| 3 | Booking tools | `check_availability.py`, `book_appointment.py`, `appointments.py` | Medium |
| 4 | Warm transfer (Twilio) | `warm_transfer.py`, `call_manager.py`, `twiml_builder.py`, `routers/twilio.py` | High |
| 5 | Monitoring event bus | `webhook_handler.py`, Socket.IO handlers in `main.py`, `event_bus.py` complete | Medium |
| 6 | Caller UI (Next.js) | `app/call/page.tsx`, `CallRoom.tsx`, `AgentStateWidget.tsx`, `useSocket.ts`, `useAgentState.ts` | Medium |
| 7 | Monitor dashboard (Next.js) | `app/monitor/page.tsx`, `TranscriptPane.tsx`, `BookingDataPanel.tsx`, `TakeOverButton.tsx`, `PostCallSummary.tsx`, `useTranscript.ts` | High |
| 8 | Post-call summary | `summary_service.py`, webhook trigger wired | Low |
| 9 | Tests + README + demo | `tests/`, `README.md` | Medium |

**Total estimated files:** ~45 Python files + ~20 TypeScript/TSX files
