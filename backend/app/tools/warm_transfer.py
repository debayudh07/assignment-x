"""
Tool: Warm transfer to a human agent.

Factory pattern — build_warm_transfer() returns a @function_tool bound to
a specific room and session via closure.

Includes import asyncio (fixes missing import bug from original plan).
"""

import asyncio

from livekit.agents import function_tool
from typing import Annotated

from app.monitoring.event_bus import post_event


def build_warm_transfer(room_name: str, session_id: str):
    """Factory: returns a tool bound to a specific call session."""

    @function_tool
    async def warm_transfer(
        reason: Annotated[
            str, "Brief reason for the transfer, e.g. billing dispute"
        ],
    ) -> str:
        """Transfer the caller to a human agent for billing, complaints, or explicit human requests."""
        await post_event(
            "call_status", {"status": "transferring", "roomName": room_name}
        )
        await post_event(
            "agent_action",
            {"action": "warm_transfer", "detail": reason, "roomName": room_name},
        )

        # Lazy import to avoid circular dependency at module level
        from app.twilio.call_manager import initiate_transfer

        asyncio.create_task(initiate_transfer(room_name, session_id, reason))
        return "I'm connecting you to a specialist now. Please hold."

    return warm_transfer
