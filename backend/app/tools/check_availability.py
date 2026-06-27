"""
Tool: Check appointment slot availability.

Uses @function_tool (v1 API, not @llm.ai_callable).
Description extracted from docstring. Parameter descriptions via Annotated.
"""

from livekit.agents import function_tool
from typing import Annotated
import aiosqlite

from app.config import settings


@function_tool
async def check_availability(
    preferred_datetime: Annotated[
        str, "ISO 8601 datetime, e.g. 2025-03-15T10:00:00"
    ],
) -> str:
    """Check if a specific date and time slot is available for booking."""
    async with aiosqlite.connect(settings.database_path) as db:
        async with db.execute(
            "SELECT COUNT(*) FROM appointments WHERE preferred_datetime = ? AND confirmed = 1",
            (preferred_datetime,),
        ) as cur:
            (count,) = await cur.fetchone()

    if count == 0:
        return f"The slot at {preferred_datetime} is available. You can confirm this booking."
    return f"The slot at {preferred_datetime} is taken. Please suggest an alternative time."
