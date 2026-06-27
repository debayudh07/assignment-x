# MedCare Voice Agent

A full-stack conversational voice AI agent designed to act as an automated receptionist for medical clinics. The agent, "Aria", uses WebRTC to hold natural conversations with patients, collect intake details, check database availability, and book appointments. 

It features a real-time admin monitoring dashboard, post-call summarization, and a Twilio-powered "warm transfer" system to instantly dial human staff and hand over complex issues.

---

## 🏗 Architecture Overview

```mermaid
graph TD
    %% Caller / Client Layer
    Client[Caller / Web Browser] -- WebRTC Audio --> LiveKit[LiveKit Cloud]
    Client -- HTTP / REST --> NextJS[Next.js Frontend]
    
    %% Next.js Frontend
    subgraph Frontend [Next.js 14 App Router]
        NextJS
        CallerUI[/call - Patient UI/]
        MonitorUI[/monitor - Admin Dashboard/]
    end
    
    %% WebRTC Platform Layer
    LiveKit -- Webhooks --> FastAPI
    
    %% Backend Layer
    subgraph Backend [FastAPI Backend]
        FastAPI[FastAPI Server]
        Agent[LiveKit Agent Process]
        SocketIO[Socket.IO Server]
        SQLite[(SQLite DB)]
        
        %% Internal Backend Flow
        FastAPI <--> SQLite
        FastAPI -- Event Bus --> SocketIO
        Agent -- Internal API --> FastAPI
        Agent <--> SQLite
    end

    %% LiveKit to Agent
    LiveKit <--> |Audio / Transcripts| Agent

    %% Third-Party Services
    subgraph AI Pipeline
        Deepgram[Deepgram STT]
        Gemini[Google Gemini 3.1 LLM]
        ElevenLabs[ElevenLabs TTS]
    end
    
    Agent --> Deepgram
    Agent --> Gemini
    Agent --> ElevenLabs

    %% Twilio Warm Transfer Flow
    subgraph Twilio [Twilio Services]
        TwilioVoice[Twilio Voice API]
    end
    Agent -- Tools --> TwilioVoice
    TwilioVoice -- TwiML Fetch --> FastAPI
    TwilioVoice -.-> HumanPhone((Human Staff Phone))

    %% Frontend connections
    SocketIO -- WebSockets --> MonitorUI
    CallerUI -.-> LiveKit
```

## ✨ Key Features

- **Real-Time Voice AI:** Low latency conversational interaction using Deepgram (STT), Gemini 3.1 Flash-Lite (LLM), and ElevenLabs (TTS) orchestrated via LiveKit.
- **Autonomous Tool Calling:** The agent securely queries a local SQLite database to check appointment availability and confirm bookings in real-time.
- **Twilio Warm Transfer:** If a patient is upset or requests a human, the agent dials a staff member's actual phone number, generates a spoken summary of the issue, and merges them into the call.
- **Live Admin Dashboard:** Staff can view auto-scrolling transcripts of patient conversations as they happen in real-time via Socket.IO.
- **Post-Call Summaries:** A structured AI summary is generated immediately after every call and saved to the dashboard.

## 🛠 Tech Stack

### Frontend
- Next.js 14 (App Router)
- React & Tailwind CSS
- `@livekit/components-react` (WebRTC UI)
- `socket.io-client` (Real-time admin monitoring)

### Backend
- Python 3.11 & FastAPI
- LiveKit Agents (v1) Python Framework
- Twilio Python SDK (TwiML & Call Bridging)
- `aiosqlite` (Asynchronous SQLite database)
- `python-socketio` (WebSocket event broadcasting)

---

## 📂 Project Structure

```text
├── backend/
│   ├── app/
│   │   ├── agent/            # LiveKit Voice Agent pipeline and Prompts
│   │   ├── db/               # SQLite Async setup and queries
│   │   ├── livekit/          # Room Service and Webhook validation
│   │   ├── monitoring/       # Event Bus & Socket.IO server
│   │   ├── routers/          # FastAPI Routes (Calls, Twilio Webhooks)
│   │   ├── summary/          # Gemini Post-Call Summary generation
│   │   ├── tools/            # Agent Tools (Booking, Checking slots, Transfer)
│   │   └── twilio/           # Twilio Client & TwiML builder
│   ├── data/                 # SQLite database & agent flag files
│   └── main.py               # Application Entrypoint
│
└── frontend/
    ├── app/                  # Next.js Routes (/call, /monitor)
    ├── components/           # React Components (UI, Transcript, Status Bar)
    ├── hooks/                # Custom React Hooks (WebSockets, WebRTC)
    └── lib/                  # Shared Types and API Fetchers
```

---

## 🚀 Getting Started

### Prerequisites
- Node.js & npm
- Python 3.11+
- [LiveKit Cloud](https://cloud.livekit.io) Account
- [Twilio](https://www.twilio.com) Account
- Deepgram, Google (Gemini), and ElevenLabs API Keys

### 1. Backend Setup

1. Navigate to the backend directory and install dependencies:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```
2. Set up your `.env` file based on `.env.example`:
   ```bash
   cp .env.example .env
   ```
   **Crucial Environment Variables:**
   - `BACKEND_URL`: Must be a public URL (like Localtunnel/Ngrok) pointing to your backend so Twilio and LiveKit webhooks can reach it.
   - `HUMAN_AGENT_PHONE`: The actual phone number Twilio will dial during a warm transfer (include country code, e.g., `+1234567890`).

3. Start the FastAPI server:
   ```bash
   python -m uvicorn app.main:socket_app --host 0.0.0.0 --port 8000 --reload
   ```

### 2. Localtunnel & Webhooks
To expose your local backend to external services:
```bash
npx localtunnel --port 8000
```
Update `BACKEND_URL` in `backend/.env` with the generated URL.
**Important:** Configure your LiveKit Dashboard Webhooks to point to `https://<YOUR_URL>/api/livekit/webhook` and enable the `room_finished` event.

### 3. Frontend Setup

1. Navigate to the frontend directory:
   ```bash
   cd frontend
   npm install
   ```
2. Create `.env.local`:
   ```env
   NEXT_PUBLIC_BACKEND_URL=http://localhost:8000
   NEXT_PUBLIC_WEBSOCKET_URL=http://localhost:8000
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 📖 Usage
- Navigate to the **Patient Portal** to initiate a WebRTC voice call with Aria. Ask to book an appointment for tomorrow.
- Open the **Admin Monitor** in a separate window to watch the live transcription and status updates.
- During the call, demand to speak to a human or complain about billing to trigger the **Twilio Warm Transfer** flow. Twilio will dial the `HUMAN_AGENT_PHONE` and read a Gemini-generated summary of the patient's issue before connecting the call.
