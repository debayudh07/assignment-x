"""
Voice Agent entrypoint — LiveKit Agents v1 API.

Uses AgentSession + Agent (not VoiceAssistant).
Event hooks on session (not assistant).
Tools via @function_tool (not @llm.ai_callable).

Run with: python -m app.agent.agent dev --url <LIVEKIT_URL>
"""

import asyncio
import os

from livekit.agents import (
    AgentSession,
    Agent,
    JobContext,
    WorkerOptions,
    AutoSubscribe,
    cli,
)
from livekit.plugins import deepgram, google as lk_google, elevenlabs

from app.agent.prompts import MAIN_SYSTEM_PROMPT
from app.agent.state_manager import StateManager, AgentState
from app.monitoring.event_bus import post_event
from app.tools.check_availability import check_availability
from app.tools.book_appointment import build_book_appointment
from app.tools.warm_transfer import build_warm_transfer

ROOM_NAME = os.environ["AGENT_ROOM_NAME"]
SESSION_ID = os.environ["AGENT_SESSION_ID"]

# Pause flag path (file-based IPC for Windows)
_FLAGS_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data", "agent_flags")
_PAUSE_FLAG = os.path.join(_FLAGS_DIR, f"{ROOM_NAME}.paused")


async def entrypoint(ctx: JobContext):
    """Main agent entrypoint — called by LiveKit worker framework."""
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)

    state_mgr = StateManager(
        on_change=lambda s: post_event(
            "agent_state", {"state": s.value, "roomName": ROOM_NAME}
        ),
        pause_flag_path=_PAUSE_FLAG,
    )

    # Start pause flag polling (Windows-compatible replacement for SIGUSR1/SIGUSR2)
    asyncio.create_task(state_mgr.poll_pause_flag())

    # --- SESSION (replaces VoiceAssistant) ---
    session = AgentSession(
        stt=deepgram.STT(model="nova-2"),
        llm=lk_google.LLM(model="gemini-3.1-flash-lite"),
        tts=elevenlabs.TTS(
            voice_id="EXAVITQu4vr4xnSDxMaL",  # Sarah (Free Tier)
            api_key=os.environ.get("ELEVEN_API_KEY", "")
        ),
    )

    # --- EVENT HOOKS on session (NOT on assistant) ---
    @session.on("user_input_transcribed")
    def on_user_input(event):
        """Handle user speech transcription — emit to monitoring."""
        if event.is_final:
            asyncio.create_task(
                post_event(
                    "transcript",
                    {"role": "user", "text": event.transcript, "roomName": ROOM_NAME},
                )
            )
            asyncio.create_task(state_mgr.set(AgentState.THINKING))

    @session.on("conversation_item_added")
    def on_item_added(event):
        """Handle agent speech — emit to monitoring."""
        from livekit.agents.llm import ChatMessage

        if isinstance(event.item, ChatMessage) and event.item.role == "assistant":
            asyncio.create_task(
                post_event(
                    "transcript",
                    {
                        "role": "agent",
                        "text": event.item.text_content,
                        "roomName": ROOM_NAME,
                    },
                )
            )

    @session.on("agent_state_changed")
    def on_state_changed(event):
        """Map AgentSession state changes to our custom state manager."""
        mapping = {
            "listening": AgentState.LISTENING,
            "thinking": AgentState.THINKING,
            "speaking": AgentState.SPEAKING,
        }
        if event.new_state in mapping:
            asyncio.create_task(state_mgr.set(mapping[event.new_state]))

    @session.on("function_tools_executed")
    def on_tools_executed(event):
        """Emit tool execution events to monitoring dashboard."""
        if event.function_calls:
            for tool_call in event.function_calls:
                asyncio.create_task(
                    post_event(
                        "agent_action",
                        {
                            "action": getattr(tool_call, "name", "unknown_tool"),
                            "roomName": ROOM_NAME,
                        },
                    )
                )

    # --- AGENT (holds instructions + tools) ---
    agent = Agent(
        instructions=MAIN_SYSTEM_PROMPT,
        tools=[
            check_availability,
            build_book_appointment(SESSION_ID, ROOM_NAME),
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

    shutdown_event = asyncio.Event()

    @ctx.room.on("participant_disconnected")
    def on_participant_disconnected(participant):
        # When the user hangs up, signal the agent to shut down
        shutdown_event.set()

    # Keep alive until room ends
    await shutdown_event.wait()


if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
