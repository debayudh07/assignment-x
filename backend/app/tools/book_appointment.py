"""
Tool: Book an appointment.

Factory pattern — build_book_appointment() returns a @function_tool bound to
a specific call session via closure.

Uses room_name closure variable (fixes the Ellipsis bug in the original plan).
"""

import uuid
import time

from livekit.agents import function_tool
from typing import Annotated
import aiosqlite

from app.config import settings
from app.monitoring.event_bus import post_event


def build_book_appointment(session_id: str, room_name: str):
    """Factory: returns a tool bound to a specific call session."""

    @function_tool
    async def book_appointment(
        caller_name: Annotated[str, "Caller's full name"],
        reason: Annotated[str, "Reason for the appointment"],
        preferred_datetime: Annotated[str, "ISO 8601 datetime"],
        contact_number: Annotated[str, "Caller's contact phone number"],
    ) -> str:
        """Book the appointment after the caller confirms all details."""
        appt_id = str(uuid.uuid4())
        booking_ref = f"BOOK-{appt_id[:6].upper()}"

        async with aiosqlite.connect(settings.database_path) as db:
            await db.execute(
                """INSERT INTO appointments
                   (id, call_session_id, caller_name, reason, preferred_datetime,
                    contact_number, confirmed, booking_ref, created_at)
                   VALUES (?,?,?,?,?,?,1,?,?)""",
                (
                    appt_id,
                    session_id,
                    caller_name,
                    reason,
                    preferred_datetime,
                    contact_number,
                    booking_ref,
                    int(time.time()),
                ),
            )
            await db.commit()

        # Emit booking data to monitoring dashboard
        await post_event(
            "booking_data",
            {
                "roomName": room_name,
                "callerName": caller_name,
                "reason": reason,
                "preferredDatetime": preferred_datetime,
                "contactNumber": contact_number,
                "bookingRef": booking_ref,
            },
        )

        return (
            f"Appointment confirmed! Booking reference: {booking_ref}. "
            f"{caller_name} is booked for {preferred_datetime}."
        )

    return book_appointment
