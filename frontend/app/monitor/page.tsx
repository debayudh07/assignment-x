/**
 * Monitoring Dashboard — /monitor
 *
 * Takes ?room=<roomName> query param.
 *
 * Layout (List View): Grid of call cards
 * Layout (Detail View): Header | [TranscriptPane (60%) | Control Panels (40%)]
 */

"use client";

import { useState, Suspense, useEffect, useMemo } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAgentState } from "@/hooks/useAgentState";
import { useTranscript } from "@/hooks/useTranscript";
import { getCallSessions } from "@/lib/api";
import AgentStateWidget from "@/components/AgentStateWidget";
import TranscriptPane from "@/components/TranscriptPane";
import BookingDataPanel from "@/components/BookingDataPanel";
import CallStatusBar from "@/components/CallStatusBar";
import TakeOverButton from "@/components/TakeOverButton";
import PostCallSummary from "@/components/PostCallSummary";
import { formatDistanceToNow, format } from "date-fns";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid } from "recharts";

// --- Dashboard List View ---
function DashboardList() {
  const router = useRouter();
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSessions = async () => {
    try {
      const data = await getCallSessions();
      setSessions(data);
    } catch (err) {
      console.error("Failed to fetch sessions:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessions();
    const interval = setInterval(fetchSessions, 5000); // Polling every 5 seconds
    return () => clearInterval(interval);
  }, []);

  // Compute analytics data
  const statusData = useMemo(() => {
    const counts = { ended: 0, active: 0, transferring: 0 };
    sessions.forEach(s => {
      if (counts.hasOwnProperty(s.status)) counts[s.status as keyof typeof counts]++;
      else counts.ended++;
    });
    return [
      { name: "Active", value: counts.active, color: "#10b981" },
      { name: "Transferring", value: counts.transferring, color: "#f59e0b" },
      { name: "Ended", value: counts.ended, color: "#94a3b8" },
    ].filter(d => d.value > 0);
  }, [sessions]);

  const timelineData = useMemo(() => {
    // Group by hour
    const groups: Record<string, number> = {};
    sessions.forEach(s => {
      const d = new Date(s.started_at * 1000);
      const key = format(d, "MMM dd HH:00");
      groups[key] = (groups[key] || 0) + 1;
    });
    // Convert to array and sort chronologically (since it's a small window usually)
    return Object.entries(groups).reverse().map(([time, count]) => ({ time, count }));
  }, [sessions]);

  return (
    <main className="flex-1 p-8 bg-grid overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              Admin <span className="text-emerald-600">Dashboard</span>
            </h1>
            <p className="text-slate-500 text-sm mt-1 font-medium tracking-wide">
              Live overview of all agent call sessions
            </p>
          </div>
          <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-100 shadow-sm">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-semibold text-emerald-700 uppercase tracking-widest">
              SYSTEM ONLINE
            </span>
          </div>
        </header>

        {loading && sessions.length === 0 ? (
          <div className="text-emerald-600/50 text-sm animate-pulse font-medium">Initializing data streams...</div>
        ) : sessions.length === 0 ? (
          <div className="text-slate-400 text-sm font-medium">No calls found in database.</div>
        ) : (
          <>
            {/* Analytics Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 glass rounded-2xl p-6 border-t-[3px] border-t-emerald-400 shadow-sm">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-6">Call Volume Timeline</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={timelineData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="time" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#0f172a', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                        itemStyle={{ color: '#10b981', fontWeight: 'bold' }}
                        cursor={{ fill: '#f8fafc' }}
                      />
                      <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="glass rounded-2xl p-6 border-t-[3px] border-t-amber-400 shadow-sm">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-6">Session Distribution</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                        stroke="none"
                      >
                        {statusData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#0f172a', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                        itemStyle={{ color: '#0f172a', fontWeight: 'bold' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* List Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => router.push(`/monitor?room=${s.room_name}`)}
                  className="glass rounded-2xl p-6 cursor-pointer hover:-translate-y-1 hover:shadow-lg hover:shadow-slate-200/50 hover:border-emerald-200 transition-all duration-300 group relative overflow-hidden bg-white"
                >
                  {/* Decorative corner accent */}
                  <div className="absolute top-0 right-0 w-12 h-12 bg-gradient-to-bl from-emerald-500/10 to-transparent pointer-events-none" />

                  <div className="flex items-center justify-between mb-4 relative z-10">
                    <div
                      className={`px-3 py-1 text-[10px] font-bold tracking-widest uppercase rounded-full ${
                        s.status === "active"
                          ? "text-emerald-700 bg-emerald-100 border border-emerald-200"
                          : s.status === "transferring"
                          ? "text-amber-700 bg-amber-100 border border-amber-200"
                          : "text-slate-500 bg-slate-100 border border-slate-200"
                      }`}
                    >
                      {s.status}
                    </div>
                    <span className="text-xs text-slate-400 font-medium">
                      {formatDistanceToNow(new Date(s.started_at * 1000), {
                        addSuffix: true,
                      })}
                    </span>
                  </div>
                  <div className="space-y-1 mb-4 relative z-10">
                    <h3 className="text-slate-900 font-bold text-sm truncate group-hover:text-emerald-600 transition-colors">
                      {s.room_name}
                    </h3>
                    <p className="text-slate-400 text-xs font-mono truncate tracking-wide">
                      SID: {s.id.split("-")[0]}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs font-bold border-t border-slate-100 pt-4 relative z-10">
                    <span className="text-slate-400 group-hover:text-emerald-600 transition-colors">
                      Open Record →
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

// --- Specific Room Detail View ---
function MonitorContent({ roomName }: { roomName: string }) {
  const router = useRouter();
  const { state, action, callStatus } = useAgentState(roomName);
  const entries = useTranscript(roomName);

  return (
    <main className="flex-1 flex flex-col h-screen overflow-hidden bg-slate-50">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-6">
          <button
            onClick={() => router.push("/monitor")}
            className="text-slate-500 hover:text-slate-800 font-medium transition-colors"
          >
            ← Back to Dashboard
          </button>
          
          <div className="flex items-center gap-4">
            {/* Live indicator */}
            <div className="flex items-center gap-2">
              <div
                className={`w-2.5 h-2.5 rounded-full ${
                  callStatus === "ended"
                    ? "bg-slate-400"
                    : "bg-emerald-500 animate-pulse"
                }`}
              />
              <span className="text-xs font-bold text-slate-500 tracking-wider">
                {callStatus === "ended" ? "ENDED" : "LIVE"}
              </span>
            </div>

            {/* Room name */}
            <span className="text-sm font-semibold text-slate-700">
              {roomName}
            </span>
          </div>
        </div>

        {/* Agent state */}
        <AgentStateWidget state={state} />
      </header>

      {/* Main content — split layout */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left: Transcript (60%) */}
        <div className="w-[60%] h-full flex flex-col border-r border-slate-200 bg-white">
          <TranscriptPane entries={entries} />
        </div>

        {/* Right: Control panels (40%) */}
        <div className="w-[40%] overflow-y-auto p-4 space-y-6 bg-slate-50">
          {/* Call Status */}
          <CallStatusBar status={callStatus} />

          {/* Booking Data */}
          <BookingDataPanel roomName={roomName} />

          {/* Agent Action */}
          {action && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-400 tracking-widest px-1 uppercase">
                LAST ACTION
              </h3>
              <div className="px-3 py-2 rounded-lg bg-teal-50 border border-teal-100">
                <span className="text-sm font-semibold text-teal-700">
                  {action}
                </span>
              </div>
            </div>
          )}

          {/* Take Over Control */}
          {callStatus !== "ended" && <TakeOverButton roomName={roomName} />}
        </div>

        {/* Post-call summary overlay */}
        {callStatus === "ended" && <PostCallSummary roomName={roomName} />}
      </div>
    </main>
  );
}

// --- Page Wrapper ---
function MonitorPageWrapper() {
  const searchParams = useSearchParams();
  const roomParam = searchParams.get("room");

  if (!roomParam) {
    return <DashboardList />;
  }

  return <MonitorContent key={roomParam} roomName={roomParam} />;
}

export default function MonitorPage() {
  return (
    <Suspense
      fallback={
        <main className="flex-1 flex items-center justify-center bg-grid">
          <div className="text-white/40 font-mono text-sm">Loading...</div>
        </main>
      }
    >
      <MonitorPageWrapper />
    </Suspense>
  );
}
