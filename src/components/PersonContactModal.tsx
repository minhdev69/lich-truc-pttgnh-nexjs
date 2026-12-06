"use client";

import { useState } from "react";
import {
  X,
  Phone,
  MessageCircle,
  Sun,
  Moon,
  Copy,
  Check,
  User,
  Pencil,
} from "lucide-react";
import {
  formatClockVietnamese,
  formatDateDDMMYYYY,
  getVietnameseWeekdayLabel,
  type ComputedSlot,
} from "@/lib/shift-calculator";

export interface PersonContactTarget {
  personName: string;
  phone?: string;
  role?: string;
  note?: string;
  avatar?: string;
  color?: string;
  date?: string;
  daySlot?: ComputedSlot | null;
  nightSlot?: ComputedSlot | null;
  isLive?: boolean;
}

interface PersonContactModalProps {
  person: PersonContactTarget;
  isAdmin?: boolean;
  onClose: () => void;
  onJumpToStaff?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function normalizeTelHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export function buildZaloHref(phone: string): string {
  let digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("84") && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return `https://zalo.me/${digits}`;
}

export function PersonContactModal({
  person,
  isAdmin = false,
  onClose,
  onJumpToStaff,
}: PersonContactModalProps) {
  const [copied, setCopied] = useState(false);

  const cleanPhone = (person.phone || "").trim();
  const hasPhone = cleanPhone.replace(/[^\d]/g, "").length >= 7;

  const handleCopyPhone = async () => {
    if (!cleanPhone) return;
    try {
      await navigator.clipboard.writeText(cleanPhone);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header gradient + Ảnh đại diện */}
        <div className="relative bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 px-6 pb-6 pt-5 text-white">
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-xl bg-white/10 p-2 text-white/80 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex flex-col items-center text-center">
            <div className="relative">
              {person.avatar ? (
                <img
                  src={person.avatar}
                  alt={person.personName}
                  className="h-24 w-24 rounded-full border-4 border-white/25 object-cover shadow-lg"
                />
              ) : (
                <div
                  style={{ backgroundColor: person.color || "#2563eb" }}
                  className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-white/25 text-2xl font-extrabold text-white shadow-lg"
                >
                  {getInitials(person.personName)}
                </div>
              )}
              {person.isLive && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow ring-2 ring-slate-900">
                  ● ĐANG TRỰC
                </span>
              )}
            </div>

            <h3 className="mt-3.5 text-lg font-extrabold tracking-tight">
              {person.personName}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-blue-200">
              {person.role || "Trực ca"}
            </p>
            {person.note && (
              <p className="mt-1.5 rounded-full bg-white/10 px-3 py-0.5 text-[11px] italic text-slate-200">
                {person.note}
              </p>
            )}
          </div>
        </div>

        {/* Nội dung thông tin ca trực & liên hệ */}
        <div className="space-y-4 p-5">
          {/* Khung giờ trực trong ngày (nếu mở từ lịch ngày) */}
          {(person.daySlot || person.nightSlot) && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
              {person.date && (
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Lịch trực {getVietnameseWeekdayLabel(person.date)},{" "}
                  {formatDateDDMMYYYY(person.date)}
                </div>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {person.daySlot && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2">
                    <Sun className="h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <div className="text-[10px] font-bold text-amber-700">
                        Ca Sáng
                      </div>
                      <div className="tabular-nums text-xs font-extrabold text-slate-900">
                        {formatClockVietnamese(person.daySlot.startTime)} –{" "}
                        {formatClockVietnamese(person.daySlot.endTime)}
                      </div>
                      <div className="text-[10px] font-semibold text-amber-800">
                        {person.daySlot.durationLabel}
                      </div>
                    </div>
                  </div>
                )}

                {person.nightSlot && (
                  <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-2">
                    <Moon className="h-4 w-4 shrink-0 text-indigo-600" />
                    <div>
                      <div className="text-[10px] font-bold text-indigo-700">
                        Ca Đêm
                      </div>
                      <div className="tabular-nums text-xs font-extrabold text-slate-900">
                        {formatClockVietnamese(person.nightSlot.startTime)} –{" "}
                        {formatClockVietnamese(person.nightSlot.endTime)}
                      </div>
                      <div className="text-[10px] font-semibold text-indigo-800">
                        {person.nightSlot.durationLabel}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Số điện thoại & Nút gọi SĐT / Zalo */}
          {hasPhone ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Số điện thoại liên hệ
                  </div>
                  <div className="mt-0.5 tabular-nums text-base font-extrabold text-slate-900">
                    {cleanPhone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <a
                  href={normalizeTelHref(cleanPhone)}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98]"
                >
                  <Phone className="h-4 w-4" />
                  Gọi SĐT
                </a>
                <a
                  href={buildZaloHref(cleanPhone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-2xl bg-[#0068FF] px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#0055d4] active:scale-[0.98]"
                >
                  <MessageCircle className="h-4 w-4" />
                  Gọi / Zalo
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center">
              <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-200/80 text-slate-500">
                <User className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold text-slate-700">
                Chưa có số điện thoại cho {person.personName}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Cập nhật số điện thoại &amp; ảnh đại diện trong mục Nhân sự để
                gọi nhanh qua SĐT hoặc Zalo.
              </p>
              {isAdmin && onJumpToStaff && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToStaff();
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Cập nhật trong Nhân sự
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
