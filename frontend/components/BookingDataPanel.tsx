/**
 * BookingDataPanel — 4 field cards showing collected booking information.
 *
 * Fields: Name, Reason, Date/Time, Contact
 * Visual states: dimmed → filled (amber highlight with scale animation)
 */

"use client";

import { useEffect, useState } from "react";
import { useSocket } from "@/hooks/useSocket";
import { User, FileText, Calendar, Phone } from "lucide-react";
import type { BookingData, BookingField } from "@/lib/types";

interface BookingDataPanelProps {
  roomName: string | null;
}

interface FieldState {
  callerName: string;
  reason: string;
  preferredDatetime: string;
  contactNumber: string;
  bookingRef: string;
}

const EMPTY_STATE: FieldState = {
  callerName: "",
  reason: "",
  preferredDatetime: "",
  contactNumber: "",
  bookingRef: "",
};

const FIELD_CONFIG = [
  {
    key: "callerName" as keyof FieldState,
    label: "Name",
    icon: User,
  },
  {
    key: "reason" as keyof FieldState,
    label: "Reason",
    icon: FileText,
  },
  {
    key: "preferredDatetime" as keyof FieldState,
    label: "Date / Time",
    icon: Calendar,
  },
  {
    key: "contactNumber" as keyof FieldState,
    label: "Contact",
    icon: Phone,
  },
];

export default function BookingDataPanel({ roomName }: BookingDataPanelProps) {
  const socket = useSocket();
  const [fields, setFields] = useState<FieldState>(EMPTY_STATE);
  const [recentlyFilled, setRecentlyFilled] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!roomName) return;

    // Fetch historical booking data
    import("@/lib/api").then(({ getCallSessionByRoom }) => {
      getCallSessionByRoom(roomName)
        .then((session) => {
          if (session && session.appointments && session.appointments.length > 0) {
            const appt = session.appointments[0];
            setFields({
              callerName: appt.caller_name || "",
              reason: appt.reason || "",
              preferredDatetime: appt.preferred_datetime || "",
              contactNumber: appt.contact_number || "",
              bookingRef: appt.booking_ref || "",
            });
            // Mark as recently filled so they pop
            setRecentlyFilled(
              new Set(["callerName", "reason", "preferredDatetime", "contactNumber"])
            );
            setTimeout(() => setRecentlyFilled(new Set()), 2000);
          }
        })
        .catch(console.error);
    });

    if (!socket) return;

    // Full booking data (on confirm)
    const handleBookingData = (d: BookingData) => {
      setFields({
        callerName: d.callerName,
        reason: d.reason,
        preferredDatetime: d.preferredDatetime,
        contactNumber: d.contactNumber,
        bookingRef: d.bookingRef,
      });
      // Flash all fields
      setRecentlyFilled(
        new Set(["callerName", "reason", "preferredDatetime", "contactNumber"])
      );
      setTimeout(() => setRecentlyFilled(new Set()), 2000);
    };

    // Incremental field fill
    const handleBookingField = (d: BookingField) => {
      setFields((prev) => ({ ...prev, [d.field]: d.value }));
      setRecentlyFilled((prev) => new Set([...prev, d.field]));
      setTimeout(() => {
        setRecentlyFilled((prev) => {
          const next = new Set(prev);
          next.delete(d.field);
          return next;
        });
      }, 2000);
    };

    socket.on("booking_data", handleBookingData);
    socket.on("booking_field", handleBookingField);

    return () => {
      socket.off("booking_data", handleBookingData);
      socket.off("booking_field", handleBookingField);
    };
  }, [socket, roomName]);

  return (
    <div className="space-y-3">
      <h3 className="text-xs font-bold text-slate-400 tracking-widest px-1 uppercase">
        BOOKING DATA
      </h3>

      <div className="grid grid-cols-2 gap-2">
        {FIELD_CONFIG.map(({ key, label, icon: Icon }) => {
          const value = fields[key];
          const isFilled = !!value;
          const isRecent = recentlyFilled.has(key);

          return (
            <div
              key={key}
              className={`relative p-3 rounded-xl border transition-all duration-500 ${
                isFilled
                  ? isRecent
                    ? "bg-amber-50 border-amber-200 scale-[1.02] shadow-sm"
                    : "bg-white border-emerald-100 shadow-sm"
                  : "bg-slate-50 border-slate-100"
              }`}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <Icon
                  size={14}
                  className={`${
                    isFilled ? "text-emerald-500" : "text-slate-400"
                  } transition-colors duration-500`}
                />
                <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase">
                  {label}
                </span>
              </div>
              <p
                className={`text-sm font-semibold truncate ${
                  isFilled ? "text-slate-800" : "text-slate-300"
                } transition-colors duration-500`}
              >
                {value || "—"}
              </p>
            </div>
          );
        })}
      </div>

      {/* Booking Reference */}
      {fields.bookingRef && (
        <div className="mt-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 shadow-sm">
          <span className="text-[10px] font-bold text-emerald-600 tracking-wider uppercase">
            BOOKING REF
          </span>
          <p className="text-lg font-bold text-emerald-800">
            {fields.bookingRef}
          </p>
        </div>
      )}
    </div>
  );
}
