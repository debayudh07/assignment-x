"""
Async CRUD operations for the call_sessions table.
"""

import json
import time
import aiosqlite
from app.config import settings


async def insert_session(session_id: str, room_name: str) -> None:
    """Create a new call session record."""
    async with aiosqlite.connect(settings.database_path) as db:
        await db.execute(
            """INSERT INTO call_sessions (id, room_name, status, started_at, transcript)
               VALUES (?, ?, 'active', ?, '[]')""",
            (session_id, room_name, int(time.time())),
        )
        await db.commit()


async def get_session(session_id: str) -> dict | None:
    """Fetch a call session by ID."""
    async with aiosqlite.connect(settings.database_path) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM call_sessions WHERE id = ?", (session_id,)
        ) as cur:
            row = await cur.fetchone()
            return dict(row) if row else None


async def get_all_sessions(limit: int = 50) -> list[dict]:
    """Fetch recent call sessions (excluding the large transcript field for list view)."""
    async with aiosqlite.connect(settings.database_path) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, room_name, status, started_at, ended_at, summary FROM call_sessions ORDER BY started_at DESC LIMIT ?",
            (limit,)
        ) as cur:
            rows = await cur.fetchall()
            return [dict(row) for row in rows]


async def get_session_by_room(room_name: str) -> dict | None:
    """Fetch a call session by room name."""
    async with aiosqlite.connect(settings.database_path) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM call_sessions WHERE room_name = ?", (room_name,)
        ) as cur:
            row = await cur.fetchone()
            return dict(row) if row else None


async def update_session_status(session_id: str, status: str) -> None:
    """Update the status of a call session."""
    async with aiosqlite.connect(settings.database_path) as db:
        await db.execute(
            "UPDATE call_sessions SET status = ? WHERE id = ?",
            (status, session_id),
        )
        await db.commit()


async def update_session_ended(session_id: str, summary: str) -> None:
    """Mark a session as ended and save the summary."""
    async with aiosqlite.connect(settings.database_path) as db:
        await db.execute(
            "UPDATE call_sessions SET status = 'ended', ended_at = ?, summary = ? WHERE id = ?",
            (int(time.time()), summary, session_id),
        )
        await db.commit()


async def append_transcript(session_id: str, role: str, text: str) -> None:
    """Append a transcript entry to the session's transcript JSON array."""
    async with aiosqlite.connect(settings.database_path) as db:
        async with db.execute(
            "SELECT transcript FROM call_sessions WHERE id = ?", (session_id,)
        ) as cur:
            row = await cur.fetchone()
            if not row:
                return
            transcript = json.loads(row[0] or "[]")

        transcript.append({"role": role, "text": text, "ts": int(time.time())})
        await db.execute(
            "UPDATE call_sessions SET transcript = ? WHERE id = ?",
            (json.dumps(transcript), session_id),
        )
        await db.commit()


async def get_transcript(session_id: str) -> list[dict]:
    """Get the transcript for a session."""
    async with aiosqlite.connect(settings.database_path) as db:
        async with db.execute(
            "SELECT transcript FROM call_sessions WHERE id = ?", (session_id,)
        ) as cur:
            row = await cur.fetchone()
            if not row:
                return []
            return json.loads(row[0] or "[]")
