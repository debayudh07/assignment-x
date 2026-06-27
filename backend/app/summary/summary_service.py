"""
Post-call and transfer summary generation using OpenAI.

- generate_summary():          Full post-call summary from transcript
- build_transfer_summary():   Brief spoken summary for human agent during transfer
"""

from openai import AsyncOpenAI

from app.agent.prompts import POST_CALL_SUMMARY_PROMPT, TRANSFER_SUMMARY_PROMPT
from app.config import settings

_client = AsyncOpenAI(
    api_key=settings.gemini_api_key,
    base_url="https://generativelanguage.googleapis.com/v1beta/openai/"
)


async def generate_summary(transcript: list[dict]) -> str:
    """Generate a structured post-call summary from the full transcript.

    Called when a call ends (room_finished webhook).
    """
    if not transcript:
        return "No transcript available for this call."

    transcript_text = "\n".join(
        f"{e['role'].upper()}: {e['text']}" for e in transcript
    )

    resp = await _client.chat.completions.create(
        model="gemini-3.1-flash-lite",
        messages=[
            {"role": "system", "content": POST_CALL_SUMMARY_PROMPT},
            {"role": "user", "content": transcript_text},
        ],
        max_tokens=300,
    )
    return resp.choices[0].message.content or ""


async def build_transfer_summary(transcript: list[dict], reason: str) -> str:
    """Build a brief spoken summary for the human agent receiving the transfer.

    Uses only the last 10 transcript entries for brevity.
    """
    if not transcript:
        return f"A caller needs assistance. Reason: {reason}"

    # Only use the last 10 entries for brevity
    recent = transcript[-10:]
    transcript_text = "\n".join(
        f"{e['role'].upper()}: {e['text']}" for e in recent
    )

    resp = await _client.chat.completions.create(
        model="gemini-3.1-flash-lite",
        messages=[
            {"role": "system", "content": TRANSFER_SUMMARY_PROMPT},
            {
                "role": "user",
                "content": f"Transfer reason: {reason}\n\nRecent conversation:\n{transcript_text}",
            },
        ],
        max_tokens=100,
    )
    return resp.choices[0].message.content or ""
