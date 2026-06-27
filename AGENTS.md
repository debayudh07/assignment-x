# Voice Agent — Coding Agent Skill Reference

> **Read this file completely before writing a single line of code.**
> Every API shape, import path, class name, event name, and pattern in this document
> comes from the official LiveKit Agents docs as of livekit-agents ≥ 1.0. The original
> implementation plan was written for v0.8 — many names and patterns have changed.
> Where the plan conflicts with this file, this file wins.

---

## 1. Pinned Dependencies (use these exact minimum versions)

```toml
# backend/pyproject.toml
[project]
requires-python = ">=3.11"
dependencies = [
  "fastapi>=0.111",
  "uvicorn[standard]>=0.29",
  "pydantic-settings>=2.2",
  "python-socketio>=5.11",
  "livekit-api>=0.7",          # server SDK: RoomServiceClient, AccessToken, WebhookReceiver
  "livekit-agents>=1.0",       # agent framework (NOT 0.8 — the API is completely different)
  "livekit-plugins-deepgram>=0.6",
  "livekit-plugins-openai>=0.8",
  "livekit-plugins-elevenlabs>=0.3",
  "livekit-plugins-silero>=0.6",
  "aiosqlite>=0.20",
  "twilio>=9.0",
  "openai>=1.30",
  "httpx>=0.27",
]
```

---

## 2. Import Map — the single most common source of errors

The plan mixes old v0.8 import paths with new v1 ones. Use **only** these:

### 2a. Server SDK (`livekit-api` package)

```python
# Room management, access tokens, webhooks
from livekit.api import (
    LiveKitAPI,            # unified async API client (preferred over individual service clients)
    AccessToken,
    VideoGrants,
    WebhookReceiver,
    CreateRoomRequest,
    DeleteRoomRequest,
    ListParticipantsRequest,
)
```

> **Do NOT use** `from livekit import api as lk_api` with `lk_api.RoomServiceClient(...)`.
> `RoomServiceClient` is deprecated. Use `LiveKitAPI` as an async context manager:
>
> ```python
> async with LiveKitAPI(url, api_key, api_secret) as lk:
>     room = await lk.room.create_room(CreateRoomRequest(name=room_name))
> ```

### 2b. Agent Framework (`livekit-agents` package)

```python
# Core agent primitives  — all from livekit.agents
from livekit.agents import (
    AgentSession,          # the main orchestrator  (was: VoiceAssistant / VoicePipelineAgent)
    Agent,                 # defines instructions + tools per-agent
    JobContext,            # passed to entrypoint
    WorkerOptions,
    AutoSubscribe,
    function_tool,         # decorator for LLM tools (was: @llm.ai_callable)
    cli,
    RoomInputOptions,      # optional, for noise cancellation config
)
# Also available from agents for events:
from livekit.agents import (
    UserInputTranscribedEvent,
    ConversationItemAddedEvent,
    AgentStateChangedEvent,
)
```

> **Do NOT import** `VoiceAssistant`, `VoicePipelineAgent`, `llm.FunctionContext`,
> `llm.ai_callable`, `llm.ChatContext().append(...)`. All are gone in v1.

### 2c. Plugin Imports

```python
from livekit.plugins import (
    deepgram,
    openai as lk_openai,
    elevenlabs,
    silero,
)
```

---

## 3. Agent Entrypoint Pattern (CRITICAL)

The original plan uses `VoiceAssistant`, `FunctionContext`, `llm.ChatContext`, and hooks like
`@assistant.on("user_speech_committed")`. **None of these exist in v1.**

### Correct v1 pattern:

```python
# backend/app/agent/agent.py
import asyncio
import os
import signal
import json

from livekit.agents import AgentSession, Agent, JobContext, WorkerOptions, function_tool, cli, AutoSubscribe
from livekit.plugins import deepgram, openai as lk_openai, elevenlabs, silero

from app.agent.prompts import MAIN_SYSTEM_PROMPT
from app.agent.state_manager import StateManager, AgentState
from app.monitoring.event_bus import post_event

ROOM_NAME  = os.environ["AGENT_ROOM_NAME"]
SESSION_ID = os.environ["AGENT_SESSION_ID"]

# --- TOOLS defined at module level using @function_tool ---
# (see Section 5 for tool definition details)

async def entrypoint(ctx: JobContext):
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)

    state_mgr = StateManager(
        on_change=lambda s: post_event("agent_state", {"state": s, "roomName": ROOM_NAME})
    )

    # SIGNAL HANDLERS for pause/resume
    def handle_pause(signum, frame):
        state_mgr.pause()

    def handle_resume(signum, frame):
        state_mgr.resume()

    signal.signal(signal.SIGUSR1, handle_pause)
    signal.signal(signal.SIGUSR2, handle_resume)

    # --- SESSION (replaces VoiceAssistant) ---
    session = AgentSession(
        stt=deepgram.STT(model="nova-2"),
        llm=lk_openai.LLM(model="gpt-4o-mini"),
        tts=elevenlabs.TTS(voice_id="21m00Tcm4TlvDq8ikWAM"),  # Rachel
        vad=silero.VAD.load(),
    )

    # --- EVENT HOOKS on session (NOT on assistant) ---
    @session.on("user_input_transcribed")
    def on_user_input(event: "UserInputTranscribedEvent"):
        if event.is_final:
            asyncio.create_task(post_event("transcript", {
                "role": "user", "text": event.transcript, "roomName": ROOM_NAME
            }))
            asyncio.create_task(state_mgr.set(AgentState.THINKING))

    @session.on("conversation_item_added")
    def on_item_added(event: "ConversationItemAddedEvent"):
        from livekit.agents.llm import ChatMessage
        if isinstance(event.item, ChatMessage) and event.item.role == "assistant":
            asyncio.create_task(post_event("transcript", {
                "role": "agent", "text": event.item.text_content, "roomName": ROOM_NAME
            }))

    @session.on("agent_state_changed")
    def on_state_changed(event: "AgentStateChangedEvent"):
        # event.new_state is a str: "initializing","listening","thinking","speaking"
        mapping = {
            "listening": AgentState.LISTENING,
            "thinking":  AgentState.THINKING,
            "speaking":  AgentState.SPEAKING,
        }
        if event.new_state in mapping:
            asyncio.create_task(state_mgr.set(mapping[event.new_state]))

    # --- AGENT (holds instructions + tools) ---
    agent = Agent(
        instructions=MAIN_SYSTEM_PROMPT,
        tools=[
            check_availability,      # imported from app.tools.check_availability
            build_book_appointment(SESSION_ID, ROOM_NAME),   # factory → FunctionTool
            build_warm_transfer(ROOM_NAME, SESSION_ID),
        ],
    )

    # --- START ---
    await session.start(
        room=ctx.room,
        agent=agent,
    )

    # Initial greeting
    await session.generate_reply(
        instructions="Greet the user warmly as Aria and ask how you can help."
    )

    await asyncio.sleep(float("inf"))   # keep alive until room ends

if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
```

---

## 4. Chat Context

The plan uses `llm.ChatContext().append(role="system", text=...)`. In v1, the system prompt
is provided directly as `Agent(instructions=...)`. Do **not** construct a `ChatContext` manually
for the system prompt.

If you need to inject extra messages mid-conversation:
```python
# Inject a chat message into a running session
from livekit.agents.llm import ChatMessage, ChatRole
session.chat_ctx.append(ChatMessage(role=ChatRole.SYSTEM, content="..."))
```

---

## 5. Tool Definition — `@function_tool` (NOT `@llm.ai_callable`)

The plan uses `@llm.ai_callable(description="...")` and `llm.TypeInfo(description="...")`.
Both are removed in v1. Use `@function_tool` with standard Python docstrings and type hints.
The framework extracts the description from the docstring automatically.

### Standalone tool (no closure needed):

```python
# backend/app/tools/check_availability.py
from livekit.agents import function_tool
from typing import Annotated
import aiosqlite
from app.config import settings

@function_tool
async def check_availability(
    preferred_datetime: Annotated[str, "ISO 8601 datetime, e.g. 2025-03-15T10:00:00"],
) -> str:
    """Check if a specific date and time slot is available for booking."""
    async with aiosqlite.connect(settings.database_path) as db:
        async with db.execute(
            "SELECT COUNT(*) FROM appointments WHERE preferred_datetime = ? AND confirmed = 1",
            (preferred_datetime,)
        ) as cur:
            (count,) = await cur.fetchone()
    if count == 0:
        return f"The slot at {preferred_datetime} is available. You can confirm this booking."
    return f"The slot at {preferred_datetime} is taken. Please suggest an alternative time."
```

### Tool factory (closure pattern for session-bound tools):

```python
# backend/app/tools/book_appointment.py
import uuid, time
from livekit.agents import function_tool
from livekit.agents.llm import FunctionTool   # type for type hints only
from typing import Annotated
import aiosqlite
from app.config import settings
from app.monitoring.event_bus import post_event

def build_book_appointment(session_id: str, room_name: str) -> FunctionTool:
    """Factory: returns a tool bound to a specific call session."""

    @function_tool
    async def book_appointment(
        caller_name:        Annotated[str, "Caller's full name"],
        reason:             Annotated[str, "Reason for the appointment"],
        preferred_datetime: Annotated[str, "ISO 8601 datetime"],
        contact_number:     Annotated[str, "Caller's contact phone number"],
    ) -> str:
        """Book the appointment after the caller confirms all details."""
        appt_id     = str(uuid.uuid4())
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

        await post_event("booking_data", {
            "roomName":          room_name,
            "callerName":        caller_name,
            "reason":            reason,
            "preferredDatetime": preferred_datetime,
            "contactNumber":     contact_number,
            "bookingRef":        booking_ref,
        })

        return (f"Appointment confirmed! Booking reference: {booking_ref}. "
                f"{caller_name} is booked for {preferred_datetime}.")

    return book_appointment
```

```python
# backend/app/tools/warm_transfer.py
import asyncio
from livekit.agents import function_tool
from livekit.agents.llm import FunctionTool
from typing import Annotated
from app.monitoring.event_bus import post_event

def build_warm_transfer(room_name: str, session_id: str) -> FunctionTool:

    @function_tool
    async def warm_transfer(
        reason: Annotated[str, "Brief reason for the transfer, e.g. billing dispute"],
    ) -> str:
        """Transfer the caller to a human agent for billing, complaints, or explicit human requests."""
        await post_event("call_status",  {"status": "transferring",   "roomName": room_name})
        await post_event("agent_action", {"action": "warm_transfer",  "detail": reason, "roomName": room_name})
        # Lazy import to avoid circular dependency at module level
        from app.twilio.call_manager import initiate_transfer
        asyncio.create_task(initiate_transfer(room_name, session_id, reason))
        return "I'm connecting you to a specialist now. Please hold."

    return warm_transfer
```

> **The `...` (Ellipsis) placeholder in the original `book_appointment` for `roomName`** is a bug.
> It must be `room_name` (the closure variable). This file fixes that.

---

## 6. LiveKit Server SDK — Room Management

The plan uses the deprecated `RoomServiceClient` and direct class instantiation.
Use `LiveKitAPI` with async context managers:

```python
# backend/app/livekit/room_service.py
from livekit.api import LiveKitAPI, AccessToken, VideoGrants, CreateRoomRequest, DeleteRoomRequest, ListParticipantsRequest
from app.config import settings

async def create_room(room_name: str) -> dict:
    async with LiveKitAPI(
        url=settings.livekit_url,
        api_key=settings.livekit_api_key,
        api_secret=settings.livekit_api_secret,
    ) as lk:
        room = await lk.room.create_room(CreateRoomRequest(name=room_name))
        return {"name": room.name, "sid": room.sid}

def generate_token(room_name: str, identity: str, is_agent: bool = False) -> str:
    token = (
        AccessToken(
            api_key=settings.livekit_api_key,
            api_secret=settings.livekit_api_secret,
        )
        .with_identity(identity)
        .with_name(identity)
        .with_grants(VideoGrants(
            room_join=True,
            room=room_name,
            can_publish=True,
            can_subscribe=True,
            agent=is_agent,
        ))
    )
    return token.to_jwt()

async def delete_room(room_name: str):
    async with LiveKitAPI(
        url=settings.livekit_url,
        api_key=settings.livekit_api_key,
        api_secret=settings.livekit_api_secret,
    ) as lk:
        await lk.room.delete_room(DeleteRoomRequest(room=room_name))

async def list_participants(room_name: str) -> list:
    async with LiveKitAPI(
        url=settings.livekit_url,
        api_key=settings.livekit_api_key,
        api_secret=settings.livekit_api_secret,
    ) as lk:
        resp = await lk.room.list_participants(ListParticipantsRequest(room=room_name))
        return list(resp.participants)
```

---

## 7. Webhook Receiver

The plan imports `WebhookReceiver` from `livekit.api` but also references `event.event` as a
string and `event.room.name`. Verify these against the actual dataclass fields:

```python
# backend/app/livekit/webhook_handler.py
from fastapi import APIRouter, Request, HTTPException
from livekit.api import WebhookReceiver
from app.config import settings

router   = APIRouter()
receiver = WebhookReceiver(
    api_key=settings.livekit_api_key,
    api_secret=settings.livekit_api_secret,
)

@router.post("/api/livekit/webhook")
async def livekit_webhook(request: Request):
    body = await request.body()
    auth_header = request.headers.get("Authorization", "")
    try:
        # receive() returns a WebhookEvent protobuf message
        event = receiver.receive(body.decode(), auth_header)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    # event.event is a string like "room_finished", "participant_joined", etc.
    if event.event == "room_finished":
        room_name  = event.room.name           # confirmed field on WebhookEvent
        # ... rest of handler
        pass

    return {"ok": True}
```

> Note: `receiver.receive()` is **synchronous** — do not `await` it.

---

## 8. Agent Subprocess — Correct CLI Entrypoint

The original plan starts the agent subprocess with:
```python
# ❌ WRONG — v0.8 style
[sys.executable, "-m", "app.agent.agent", "start", "--room", room_name, "--url", ...]
```

In v1, `cli.run_app` interprets `sys.argv`. The correct invocation:

```python
# backend/app/livekit/agent_runner.py
import subprocess, sys, os

_agent_processes: dict[str, subprocess.Popen] = {}

def spawn_agent(room_name: str, session_id: str):
    env = {
        **os.environ,
        "AGENT_ROOM_NAME": room_name,
        "AGENT_SESSION_ID": session_id,
    }
    # v1 CLI: python -m app.agent.agent dev  OR  python -m app.agent.agent start
    # Use "dev" for development (with hot-reload awareness), "start" for production.
    proc = subprocess.Popen(
        [sys.executable, "-m", "app.agent.agent", "dev",
         "--url", os.environ["LIVEKIT_URL"]],
        env=env,
    )
    _agent_processes[room_name] = proc

def terminate_agent(room_name: str):
    proc = _agent_processes.pop(room_name, None)
    if proc:
        proc.terminate()

def pause_agent(room_name: str):
    import signal as _signal
    proc = _agent_processes.get(room_name)
    if proc:
        proc.send_signal(_signal.SIGUSR1)

def resume_agent(room_name: str):
    import signal as _signal
    proc = _agent_processes.get(room_name)
    if proc:
        proc.send_signal(_signal.SIGUSR2)
```

---

## 9. Session `generate_reply` — Correct Usage

The plan calls `assistant.say("Hello! ...")`. In v1:

```python
# Trigger a spoken reply from the agent with custom instructions
await session.generate_reply(
    instructions="Greet the user warmly as Aria and ask how you can help."
)
```

This is the correct v1 method. `session.say()` also exists for plain TTS without LLM:
```python
await session.say("Please hold while I connect you to a specialist.")
```

---

## 10. Events Reference — v1 AgentSession

Use **only** these event names and event object fields:

| Event name (string)       | Event class                    | Key fields                                      |
|---------------------------|--------------------------------|-------------------------------------------------|
| `"user_input_transcribed"` | `UserInputTranscribedEvent`   | `.transcript`, `.is_final`, `.language`          |
| `"conversation_item_added"` | `ConversationItemAddedEvent` | `.item` (a `ChatMessage`); `.item.role`, `.item.text_content`, `.item.interrupted` |
| `"agent_state_changed"`   | `AgentStateChangedEvent`       | `.new_state` (str: `"listening"`, `"thinking"`, `"speaking"`, `"initializing"`)     |
| `"user_state_changed"`    | `UserStateChangedEvent`        | `.new_state` (str: `"speaking"`, `"listening"`, `"away"`)           |
| `"function_tools_executed"` | `FunctionToolsExecutedEvent` | `.tools_called` list, `.output`                 |
| `"close"`                 | —                              | session ended                                   |

Do **NOT** use these v0.8 event names — they do not exist:
- `"user_speech_committed"` ❌
- `"agent_speech_committed"` ❌
- `"agent_started_speaking"` ❌
- `"agent_stopped_speaking"` ❌
- `"function_calls_collected"` ❌

Map to v1 equivalents:
- User transcript → `"user_input_transcribed"` with `event.is_final == True`
- Agent transcript → `"conversation_item_added"` with `event.item.role == "assistant"`
- Agent speaking start/stop → `"agent_state_changed"` with `event.new_state in ("speaking", "listening")`
- Tool calls → `"function_tools_executed"`

---

## 11. `Agent` Class — Instructions and Tools

```python
from livekit.agents import Agent

agent = Agent(
    instructions="You are Aria ...",   # system prompt string
    tools=[fn_tool_1, fn_tool_2, ...], # list of FunctionTool objects from @function_tool
)
```

- `instructions` replaces the old `chat_ctx` system message.
- `tools` replaces the old `fnc_ctx` / `FunctionContext`.
- There is no `allow_interruptions` or `interrupt_speech_duration` on `Agent` — these go on `AgentSession` via `TurnHandlingOptions` if needed.

---

## 12. `AgentSession` Constructor Options

```python
from livekit.agents import AgentSession

session = AgentSession(
    stt=deepgram.STT(model="nova-2"),
    llm=lk_openai.LLM(model="gpt-4o-mini"),
    tts=elevenlabs.TTS(voice_id="..."),
    vad=silero.VAD.load(),
    # Optional turn-detection / interruption control:
    # turn_handling=TurnHandlingOptions(...)
    # user_away_timeout=30.0,   # seconds before user marked "away"
)
```

Do **not** pass `chat_ctx`, `fnc_ctx`, `interrupt_speech_duration`, or `interrupt_min_words`
— these constructor parameters were removed in v1. The Silero VAD `min_silence_duration_ms`
tuning is done by passing options directly to `silero.VAD.load(...)`.

---

## 13. `aiosqlite` — Async Context Manager Pattern

The plan uses `async with await get_db() as db:`. The correct idiom:

```python
# CORRECT
async with aiosqlite.connect(settings.database_path) as db:
    db.row_factory = aiosqlite.Row
    await db.execute("PRAGMA journal_mode=WAL")
    async with db.execute("SELECT ...", (...,)) as cur:
        row = await cur.fetchone()
    await db.commit()

# WRONG — do not double-await
async with await aiosqlite.connect(...) as db: ...  # ❌
```

For the `init_db` migration function:
```python
async def init_db():
    async with aiosqlite.connect(settings.database_path) as db:
        await db.executescript(CREATE_TABLES)
        await db.commit()
```

---

## 14. Socket.IO ASGI Mount (FastAPI)

The plan mounts Socket.IO correctly, but the `sio.event` handler signature for data payloads
must be **a single `data` dict**, not bare string positional arguments:

```python
# CORRECT — data comes as a dict
@sio.event
async def monitor_join(sid, data):          # data = {"roomName": "..."}
    room_name = data["roomName"]
    await sio.enter_room(sid, f"room:{room_name}")

@sio.event
async def takeover_request(sid, data):      # data = {"roomName": "..."}
    await handle_takeover(sid, data["roomName"])

@sio.event
async def takeover_end(sid, data):          # data = {"roomName": "..."}
    resume_agent(data["roomName"])

# WRONG — bare string parameter
@sio.event
async def monitor_join(sid, room_name: str): ...   # ❌ will receive a dict, not a str
```

Run uvicorn against `socket_app`, NOT `fastapi_app`:
```bash
uvicorn app.main:socket_app --host 0.0.0.0 --port 8000 --reload
```

---

## 15. Twilio TwiML — `vr.dial().conference(...)` Correct API

```python
from twilio.twiml.voice_response import VoiceResponse

vr = VoiceResponse()
dial = vr.dial()                        # returns a Dial verb object
dial.conference(                        # append Conference to the Dial
    conf_name,
    start_conference_on_enter=True,
    end_conference_on_exit=True,
)
```

Do **not** call `vr.dial().conference(...)` as a chained expression and discard the result —
Twilio's helper library builds the XML tree through side-effects on the object graph.
`vr.dial()` both modifies `vr` AND returns the Dial noun. `dial.conference(...)` modifies
the Dial noun. Both lines are needed.

---

## 16. Bug List From the Original Plan (complete)

| Location | Bug | Fix |
|---|---|---|
| `agent.py` imports | `from livekit.agents.voice_assistant import VoiceAssistant` | Removed in v1. Use `AgentSession` + `Agent` |
| `agent.py` | `llm.ChatContext().append(role="system", text=...)` | Pass `instructions=` to `Agent(...)` |
| `agent.py` | `llm.FunctionContext()` + `fnc_ctx.ai_callable(...)` | Removed. Pass `tools=[...]` to `Agent(...)` |
| `agent.py` | `@assistant.on("user_speech_committed")` | Use `@session.on("user_input_transcribed")` |
| `agent.py` | `@assistant.on("agent_speech_committed")` | Use `@session.on("conversation_item_added")` with role check |
| `agent.py` | `@assistant.on("agent_started_speaking")` | Use `@session.on("agent_state_changed")` checking `event.new_state == "speaking"` |
| `agent.py` | `@assistant.on("function_calls_collected")` | Use `@session.on("function_tools_executed")` |
| `agent.py` | `assistant.start(ctx.room)` | Use `await session.start(room=ctx.room, agent=agent)` |
| `agent.py` | `await assistant.say("Hello! ...")` | Use `await session.generate_reply(instructions="...")` |
| `check_availability.py` | `@llm.ai_callable(description="...")` | Use `@function_tool` with docstring |
| `check_availability.py` | `llm.TypeInfo(description="...")` | Use `Annotated[str, "description string"]` |
| `book_appointment.py` | `@llm.ai_callable(description="...")` inside factory | Use `@function_tool` inside factory |
| `book_appointment.py` | `"roomName": ...` (Ellipsis literal) | Use `"roomName": room_name` (closure variable) |
| `warm_transfer.py` | `asyncio.create_task(...)` without `import asyncio` at top | Add `import asyncio` to the module |
| `room_service.py` | `lk_api.RoomServiceClient(...)` | Use `LiveKitAPI(...)` async context manager |
| `room_service.py` | `from livekit import api as lk_api` | Use `from livekit.api import LiveKitAPI, ...` |
| `webhook_handler.py` | `receiver = WebhookReceiver(api_key, api_secret)` positional args | Use keyword args: `WebhookReceiver(api_key=..., api_secret=...)` |
| `agent_runner.py` | Subprocess CLI args: `"start", "--room", room_name, "--url", ...` | Use `"dev"` or `"start"` (no `--room` arg; room is passed via env) |
| `twilio.py` router | `@sio.event async def monitor_join(sid, room_name: str)` (in plan prose) | `room_name` comes from a `data` dict: `async def monitor_join(sid, data)` |
| `database.py` | `async with await get_db() as db:` | Remove `await`: `async with aiosqlite.connect(...) as db:` |
| `main.py` | Missing `import asyncio` in several places | Always import asyncio at the top of every file that uses `asyncio.create_task` |

---

## 17. State Manager — No Changes Needed

The `StateManager` class in the plan is correct Python. No changes required.

---

## 18. Summary of Correct File Shapes

```
backend/app/
├── agent/
│   ├── agent.py          # entrypoint: AgentSession + Agent + @session.on events
│   ├── prompts.py        # MAIN_SYSTEM_PROMPT, TRANSFER_SUMMARY_PROMPT, POST_CALL_SUMMARY_PROMPT (unchanged)
│   └── state_manager.py  # AgentState enum + StateManager (unchanged)
│
├── tools/
│   ├── check_availability.py   # @function_tool (no @llm.ai_callable)
│   ├── book_appointment.py     # def build_book_appointment(session_id, room_name) → FunctionTool
│   └── warm_transfer.py        # def build_warm_transfer(room_name, session_id) → FunctionTool
│
├── livekit/
│   ├── room_service.py         # LiveKitAPI async context manager (no RoomServiceClient)
│   ├── agent_runner.py         # subprocess.Popen with "dev" CLI arg
│   └── webhook_handler.py      # WebhookReceiver(api_key=..., api_secret=...)
│
├── twilio/
│   ├── client.py               # twilio.rest.Client singleton (unchanged)
│   ├── call_manager.py         # initiate_transfer, get_transfer, set_transfer_status (unchanged)
│   └── twiml_builder.py        # VoiceResponse helpers (unchanged)
│
├── db/
│   ├── database.py             # aiosqlite.connect (no double-await)
│   ├── appointments.py         # async CRUD (unchanged)
│   └── call_sessions.py        # async CRUD (unchanged)
│
├── monitoring/
│   └── event_bus.py            # socketio.AsyncServer + post_event (unchanged)
│
├── summary/
│   └── summary_service.py      # AsyncOpenAI (unchanged)
│
├── routers/
│   ├── calls.py                # unchanged
│   ├── rooms.py                # unchanged
│   ├── appointments.py         # unchanged
│   └── twilio.py               # sio.event handlers take (sid, data) not (sid, str)
│
├── config.py                   # pydantic_settings BaseSettings (unchanged)
└── main.py                     # socket_app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)
```

---

## 19. Quick Reference: Before You Write Any Code

1. **API version**: `livekit-agents >= 1.0`. Everything agent-related uses `AgentSession` + `Agent`.
2. **Tool decorator**: `@function_tool` (not `@llm.ai_callable`).
3. **Tool arguments**: `Annotated[str, "description"]` (not `llm.TypeInfo(...)`).
4. **System prompt**: `Agent(instructions="...")` (not `llm.ChatContext`).
5. **Events**: subscribe on `session`, not `assistant`. Event names listed in Section 10.
6. **Room management**: `LiveKitAPI` async context manager (not `RoomServiceClient`).
7. **aiosqlite**: `async with aiosqlite.connect(...) as db` (no `await` before `aiosqlite`).
8. **Socket.IO event handlers**: `async def handler(sid, data)` where `data` is a dict.
9. **Subprocess CLI**: `"dev"` command (not `"start", "--room", ...`).
10. **TwiML Dial**: `dial = vr.dial(); dial.conference(...)` — two lines, not chained.
