from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables / .env file."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # ── LiveKit ──────────────────────────────────────────────────
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str

    # ── LLM ──────────────────────────────────────────────────────
    openai_api_key: str = ""
    groq_api_key: str = ""  # optional Groq fallback
    gemini_api_key: str = ""  # Gemini API Key

    # ── STT / TTS ────────────────────────────────────────────────
    deepgram_api_key: str
    elevenlabs_api_key: str

    # ── Twilio ───────────────────────────────────────────────────
    twilio_account_sid: str
    twilio_auth_token: str
    twilio_phone_number: str
    human_agent_phone: str

    # ── App ──────────────────────────────────────────────────────
    backend_url: str = "http://localhost:8000"  # public URL for Twilio callbacks
    database_path: str = "./data/voice_agent.db"
    cors_origins: list[str] = ["http://localhost:3000"]


settings = Settings()
