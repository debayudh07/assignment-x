"""
Agent subprocess management.

Spawns the LiveKit agent worker as a subprocess for each call room.
Uses file-based flags for pause/resume (Windows-compatible, replacing POSIX signals).
"""

import subprocess
import sys
import os
from typing import Optional
from app.config import settings

_agent_processes: dict[str, subprocess.Popen] = {}

# Directory for pause/resume flag files
_FLAGS_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data", "agent_flags")


def _ensure_flags_dir() -> None:
    os.makedirs(_FLAGS_DIR, exist_ok=True)


def _pause_flag_path(room_name: str) -> str:
    return os.path.join(_FLAGS_DIR, f"{room_name}.paused")


def spawn_agent(room_name: str, session_id: str) -> None:
    """Launch the agent worker as a subprocess for the given room.

    Uses 'dev' CLI command per AGENTS.md Section 8.
    Room name and session ID passed via environment variables (not CLI args).
    """
    _ensure_flags_dir()

    # Remove any stale pause flag
    flag_path = _pause_flag_path(room_name)
    if os.path.exists(flag_path):
        os.remove(flag_path)

    env = {
        **os.environ,
        "AGENT_ROOM_NAME": room_name,
        "AGENT_SESSION_ID": session_id,
        "LIVEKIT_URL": settings.livekit_url,
        "LIVEKIT_API_KEY": settings.livekit_api_key,
        "LIVEKIT_API_SECRET": settings.livekit_api_secret,
        "OPENAI_API_KEY": settings.openai_api_key,
        "ELEVEN_API_KEY": settings.elevenlabs_api_key,
        "DEEPGRAM_API_KEY": settings.deepgram_api_key,
        "GOOGLE_API_KEY": getattr(settings, "gemini_api_key", ""),
        "GEMINI_API_KEY": getattr(settings, "gemini_api_key", ""),
    }

    # v1 CLI: python -m app.agent.agent dev --url <LIVEKIT_URL>
    proc = subprocess.Popen(
        [
            sys.executable, "-m", "app.agent.agent", "dev",
            "--url", settings.livekit_url,
        ],
        env=env,
        cwd=os.path.join(os.path.dirname(__file__), "..", ".."),
    )
    _agent_processes[room_name] = proc


def terminate_agent(room_name: str) -> None:
    """Terminate the agent subprocess for a room."""
    proc = _agent_processes.pop(room_name, None)
    if proc:
        proc.terminate()

    # Clean up pause flag
    flag_path = _pause_flag_path(room_name)
    if os.path.exists(flag_path):
        os.remove(flag_path)


def pause_agent(room_name: str) -> None:
    """Signal the agent to pause by creating a flag file.

    Windows-compatible alternative to POSIX SIGUSR1.
    The agent process polls for this file.
    """
    _ensure_flags_dir()
    flag_path = _pause_flag_path(room_name)
    with open(flag_path, "w") as f:
        f.write("paused")


def resume_agent(room_name: str) -> None:
    """Signal the agent to resume by removing the flag file.

    Windows-compatible alternative to POSIX SIGUSR2.
    """
    flag_path = _pause_flag_path(room_name)
    if os.path.exists(flag_path):
        os.remove(flag_path)
