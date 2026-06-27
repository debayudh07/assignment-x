"""
TwiML response builder helpers.

Uses correct Twilio pattern: dial = vr.dial(); dial.conference(...) — two separate lines.
Per AGENTS.md Section 15, do NOT chain vr.dial().conference(...).
"""

from twilio.twiml.voice_response import VoiceResponse


def build_summary_gather(summary_text: str, session_id: str, callback_url: str) -> str:
    """Build TwiML that reads a summary and gathers a digit response.

    Human agent hears the summary, then presses 1 to accept or 2 to decline.
    """
    vr = VoiceResponse()
    vr.say(summary_text, voice="Polly.Joanna")

    gather = vr.gather(
        num_digits=1,
        action=f"{callback_url}/api/twilio/decision?session={session_id}",
        method="POST",
    )
    gather.say("Press 1 to accept this call. Press 2 to decline.")

    vr.say("We did not receive your input. Ending call.")
    return str(vr)


def build_conference_join(conf_name: str) -> str:
    """Build TwiML to join a conference bridge.

    Uses two-line pattern per AGENTS.md: dial = vr.dial(); dial.conference(...)
    """
    vr = VoiceResponse()
    vr.say("Connecting you now.", voice="Polly.Joanna")

    # Two separate lines — do NOT chain
    dial = vr.dial()
    dial.conference(
        conf_name,
        start_conference_on_enter=True,
        end_conference_on_exit=True,
    )

    return str(vr)


def build_decline_response() -> str:
    """Build TwiML for when the human agent declines the transfer."""
    vr = VoiceResponse()
    vr.say(
        "Understood. We'll let the caller know you're unavailable.",
        voice="Polly.Joanna",
    )
    vr.hangup()
    return str(vr)
