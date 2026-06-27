/**
 * Landing page — Links to /call and /monitor.
 *
 * Premium medical design: clean white, soft shadows, emerald accents.
 */

import Link from "next/link";
import { Phone, Activity } from "lucide-react";

export default function HomePage() {
  return (
    <main className="flex-1 flex flex-col items-center justify-center bg-grid relative overflow-hidden min-h-screen">
      {/* Background gradients for soft medical lighting */}
      <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-emerald-500/5 rounded-full blur-[120px] -z-10 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-teal-500/5 rounded-full blur-[100px] -z-10 pointer-events-none" />

      {/* Header */}
      <div className="text-center mb-16 space-y-5 z-10 px-4">
        <div className="inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 mb-4">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-semibold text-emerald-700 uppercase tracking-widest">
            Voice Agent Platform
          </span>
        </div>

        <h1 className="text-5xl md:text-6xl font-extrabold tracking-tight text-slate-900">
          <span className="gradient-text">MedCare</span> Clinic
        </h1>

        <p className="text-lg text-slate-600 max-w-xl mx-auto leading-relaxed">
          AI-powered appointment scheduling with live monitoring and seamless
          warm transfer to our human care team.
        </p>
      </div>

      {/* Cards */}
      <div className="flex flex-col sm:flex-row gap-8 z-10 px-4 w-full max-w-4xl justify-center">
        {/* Caller Card */}
        <Link href="/call" className="group">
          <div className="glass rounded-3xl p-8 w-full sm:w-80 h-full flex flex-col space-y-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-emerald-500/10 hover:border-emerald-500/30">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center group-hover:bg-emerald-100 transition-colors shadow-inner border border-emerald-100">
              <Phone className="w-6 h-6 text-emerald-600" />
            </div>

            <div className="flex-1">
              <h2 className="text-xl font-bold text-slate-900 mb-2">
                Patient Intake
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed">
                Experience our AI voice assistant for booking appointments and checking availability.
              </p>
            </div>

            <div className="flex items-center gap-2 text-emerald-600 font-semibold text-sm pt-4 border-t border-slate-100">
              <span>Start session</span>
              <span className="group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </div>
        </Link>

        {/* Monitor Card */}
        <Link href="/monitor" className="group">
          <div className="glass rounded-3xl p-8 w-full sm:w-80 h-full flex flex-col space-y-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-teal-500/10 hover:border-teal-500/30">
            <div className="w-14 h-14 rounded-2xl bg-teal-50 flex items-center justify-center group-hover:bg-teal-100 transition-colors shadow-inner border border-teal-100">
              <Activity className="w-6 h-6 text-teal-600" />
            </div>

            <div className="flex-1">
              <h2 className="text-xl font-bold text-slate-900 mb-2">
                Staff Dashboard
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed">
                Monitor live AI calls, review transcripts, and intercept calls requiring human attention.
              </p>
            </div>

            <div className="flex items-center gap-2 text-teal-600 font-semibold text-sm pt-4 border-t border-slate-100">
              <span>Open dashboard</span>
              <span className="group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </div>
        </Link>
      </div>

      {/* Footer */}
      <div className="mt-20 text-center z-10 mb-8">
        <p className="text-xs text-slate-400 font-medium tracking-wide">
          Powered by LiveKit · Deepgram · OpenAI · ElevenLabs · Twilio
        </p>
      </div>
    </main>
  );
}
