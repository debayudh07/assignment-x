"""
Async CRUD operations for the appointments table.
"""

import aiosqlite
from app.config import settings


async def list_appointments() -> list[dict]:
    """List all appointments."""
    async with aiosqlite.connect(settings.database_path) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM appointments ORDER BY created_at DESC"
        ) as cur:
            rows = await cur.fetchall()
            return [dict(row) for row in rows]


async def get_appointment(appt_id: str) -> dict | None:
    """Get a single appointment by ID."""
    async with aiosqlite.connect(settings.database_path) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM appointments WHERE id = ?", (appt_id,)
        ) as cur:
            row = await cur.fetchone()
            return dict(row) if row else None


async def get_appointments_by_session(session_id: str) -> list[dict]:
    """Get all appointments for a specific call session."""
    async with aiosqlite.connect(settings.database_path) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM appointments WHERE call_session_id = ?", (session_id,)
        ) as cur:
            rows = await cur.fetchall()
            return [dict(row) for row in rows]
