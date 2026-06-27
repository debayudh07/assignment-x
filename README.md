# Voice Agent — MedCare Clinic

A full-stack medical voice agent built using Next.js, FastAPI, LiveKit, Twilio, and OpenAI's Gemini 3.1 Flash Lite / GPT-4o-mini.

## Features
- **Frontend**: A sleek, modern "Medical Theme" Next.js interface for patient intake and admin monitoring.
- **Backend**: FastAPI server coordinating LiveKit connections, Twilio warm transfers, and SQLite data management.
- **Voice Agent**: A conversational AI powered by LiveKit Agents, Deepgram STT, ElevenLabs TTS, and Silero VAD.
- **Admin Dashboard**: Real-time monitoring of calls, LiveKit transcripts, and post-call summaries.

## Getting Started

### Prerequisites
- Node.js (for frontend)
- Python 3.11+ (for backend)
- LiveKit Cloud account
- Twilio Account (for warm transfers)

### Running the Backend
```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn app.main:socket_app --host 0.0.0.0 --port 8000 --reload
```

### Running the Frontend
```bash
cd frontend
npm install
npm run dev
```
