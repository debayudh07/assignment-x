"""
Agent state management with file-based pause/resume for Windows compatibility.

AgentState enum tracks the agent's current mode.
StateManager handles transitions and provides a wait_if_paused() gate
for the agent to check before processing each turn.
"""

import asyncio
import os
from enum import Enum
from typing import Callable, Optional, Awaitable


class AgentState(str, Enum):
    IDLE = "idle"
    LISTENING = "listening"
    THINKING = "thinking"
    SPEAKING = "speaking"
    TRANSFERRING = "transferring"
    PAUSED = "paused"  # watcher takeover active
    ENDED = "ended"


class StateManager:
    """Manages agent state transitions with an async callback on change.

    Supports pause/resume via file-based flags (Windows-compatible).
    """

    def __init__(
        self,
        on_change: Optional[Callable[[AgentState], Awaitable[None]]] = None,
        pause_flag_path: Optional[str] = None,
    ):
        self.state = AgentState.IDLE
        self._on_change = on_change
        self._pause_event = asyncio.Event()
        self._pause_event.set()  # not paused by default
        self._pause_flag_path = pause_flag_path

    async def set(self, new_state: AgentState) -> None:
        """Set a new state and trigger the on_change callback."""
        self.state = new_state
        if self._on_change:
            await self._on_change(new_state)

    def pause(self) -> None:
        """Pause the agent (blocks at wait_if_paused)."""
        self._pause_event.clear()
        asyncio.create_task(self.set(AgentState.PAUSED))

    def resume(self) -> None:
        """Resume the agent."""
        self._pause_event.set()
        asyncio.create_task(self.set(AgentState.LISTENING))

    async def wait_if_paused(self) -> None:
        """Agent awaits this before processing each LLM turn."""
        await self._pause_event.wait()

    def check_pause_flag(self) -> bool:
        """Check if the file-based pause flag exists (Windows IPC)."""
        if self._pause_flag_path and os.path.exists(self._pause_flag_path):
            return True
        return False

    async def poll_pause_flag(self) -> None:
        """Continuously poll the pause flag file for Windows compatibility.

        This replaces POSIX signal-based pause/resume.
        """
        was_paused = False
        while True:
            is_paused = self.check_pause_flag()
            if is_paused and not was_paused:
                self.pause()
                was_paused = True
            elif not is_paused and was_paused:
                self.resume()
                was_paused = False
            await asyncio.sleep(0.5)
