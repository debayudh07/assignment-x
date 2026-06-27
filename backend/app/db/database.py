"""
Database initialization and connection helpers.

Uses aiosqlite with WAL mode for concurrent read access.
Schema is auto-created on startup via init_db().
"""

import os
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


async def init_db() -> None:
    """Create tables if they don't exist. Called once during FastAPI lifespan."""
    # Ensure the data directory exists
    db_dir = os.path.dirname(DB_PATH)
    if db_dir:
        os.makedirs(db_dir, exist_ok=True)

    async with aiosqlite.connect(DB_PATH) as db:
        await db.executescript(CREATE_TABLES)
        await db.commit()
