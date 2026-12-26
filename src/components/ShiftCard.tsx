"use client";

import { useState } from "react";
import {
  Sun,
  Moon,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  Clock,
  Users,
  Sparkles,
  Copy,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
  RotateCcw,
} from "lucide-react";
import {
  formatClockVietnamese,
  formatDelta,
  formatDuration,
  type ComputedShiftSummary,
  type ComputedSlot,
} from "@/lib/shift-calculator";

interface ShiftCardProps {
  shift: ComputedShiftSummary;
  isAdmin: boolean;
  activeSlotId?: string | null;
  searchQuery: string;
  onAddClick: () => void;
  onEditClick: (slot: ComputedSlot) => void;
  onRequestDeleteSlot: (slot: ComputedSlot) => void;
  onPersonClick: (slot: ComputedSlot, isLive: boolean) => void;
  onMoveSlot: (slot: ComputedSlot, direction: "up" | "down") => Promise<void>;
  onQuickFill: () => Promise<void>;
  onCopyYesterday: () => Promise<void>;
  onClearShift: () => Promise<void>;
  onResetShiftTimes?: () => Promise<void>;
}

const TIMELINE_PALETTE_DAY = [
  "bg-amber-400/90",
  "bg-orange-400/90",
  "bg-yellow-400/90",
  "bg-amber-500/90",
  "bg-sky-400/90",
  "bg-blue-400/90",
  "bg-cyan-500/90",
  "bg-teal-400/90",
];

const TIMELINE_PALETTE_NIGHT = [
  "bg-indigo-500/90",
  "bg-violet-500/90",
  "bg-blue-600/90",
  "bg-purple-500/90",
  "bg-slate-600/90",
  "bg-indigo-600/90",
  "bg-sky-600/90",
  "bg-cyan-600/90",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function ShiftCard({
  shift,
  isAdmin,
  activeSlotId,
  searchQuery,
  onAddClick,
  onEditClick,
  onRequestDeleteSlot,
  onPersonClick,
  onMoveSlot,
  onQuickFill,
  onCopyYesterday,
  onClearShift,
  onResetShiftTimes,
}: ShiftCardProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const isDay = shift.shiftType === "day";
  const palette = isDay ? TIMELINE_PALETTE_DAY : TIMELINE_PALETTE_NIGHT;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const handleMove = async (slot: ComputedSlot, dir: "up" | "down") => {
    setBusyId(slot._id);
    try {
      await onMoveSlot(slot, dir);
    } finally {
      setBusyId(null);
    }
  };

  const runShiftAction = async (fn: () => Promise<void>) => {
    setActionLoading(true);
    try {
      await fn();
    } finally {
      setActionLoading(false);
    }
  };

  const statusStyles = {
    empty: "border-slate-200 bg-slate-100 text-slate-600",
    understaffed: "border-amber-200 bg-amber-50 text-amber-800",
    standard: "border-emerald-200 bg-emerald-50 text-emerald-800",
    overstaffed: "border-cyan-200 bg-cyan-50 text-cyan-800",
  }[shift.status];

  return (
    <section className="flex flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm">
      {/* Header ca trực */}
      <div
        className={`relative px-5 py-4 text-white ${
          isDay
            ? "bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500"
            : "bg-gradient-to-br from-slate-900 via-indigo-900 to-blue-900"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-xs">
              {isDay ? (
                <Sun className="h-6 w-6 text-white" />
              ) : (
                <Moon className="h-6 w-6 text-indigo-100" />
              )}
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                {shift.label}
              </h2>
              <p className="tabular-nums text-xs font-medium text-white/90">
                {shift.timeRange} • Tổng 12 tiếng
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1">
            <div className="flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold backdrop-blur-xs">
              <Users className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {shift.peopleCount}/{shift.standardPeopleCount} người
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs font-semibold text-white/95">
              <Clock className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {shift.averageDurationLabel}/người
              </span>
            </div>
          </div>
        </div>

        {/* Thanh Timeline 12 tiếng tỷ lệ theo từng người */}
        {shift.slots.length > 0 && (
          <div className="mt-4">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-black/20 p-0.5 gap-0.5">
              {shift.slots.map((slot, idx) => {
                const isLive = activeSlotId === slot._id;
                const totalSlotDur = shift.slots.reduce(
                  (sum, s) => sum + s.durationMinutes,
                  0
                );
                const timelineBase = Math.max(shift.totalMinutes, totalSlotDur);
                const widthPct = (slot.durationMinutes / timelineBase) * 100;
                return (
                  <div
                    key={slot._id}
                    style={{ width: `${widthPct}%` }}
                    title={`${slot.startTime}–${slot.endTime}: ${slot.personName} (${slot.durationLabel})`}
                    className={`h-full rounded-full transition-all ${
                      isLive
                        ? "bg-emerald-300 ring-2 ring-white"
                        : palette[idx % palette.length]
                    }`}
                  />
                );
              })}
              {(shift.uncoveredMinutes ?? 0) > 0 && (
                <div
                  style={{
                    width: `${((shift.uncoveredMinutes ?? 0) / shift.totalMinutes) * 100}%`,
                  }}
                  title={`Còn trống ${formatDuration(shift.uncoveredMinutes!)} cuối ca chưa có người trực`}
                  className="h-full rounded-full bg-red-400/80"
                />
              )}
            </div>
            <div className="mt-1 flex justify-between tabular-nums text-[10px] font-medium text-white/75">
              <span>{isDay ? "06:00" : "18:00"}</span>
              <span>{isDay ? "12:00" : "00:00"}</span>
              <span>{isDay ? "18:00" : "06:00 (+1)"}</span>
            </div>
          </div>
        )}
      </div>

      {/* Dải trạng thái tự động tăng / giảm thời gian trực */}
      <div
        className={`flex items-center justify-between gap-2 border-b px-4 py-2.5 text-xs font-medium ${statusStyles}`}
      >
        <div className="flex items-center gap-2">
          {shift.status === "standard" && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          )}
          {shift.status === "understaffed" && (
            <TrendingUp className="h-4 w-4 shrink-0 text-amber-600" />
          )}
          {shift.status === "overstaffed" && (
            <TrendingDown className="h-4 w-4 shrink-0 text-cyan-600" />
          )}
          {shift.status === "empty" && (
            <AlertTriangle className="h-4 w-4 shrink-0 text-slate-500" />
          )}
          <span>{shift.statusMessage}</span>
        </div>
        {shift.peopleCount > 0 && (
          <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 tabular-nums text-[11px] font-bold">
            {formatDelta(shift.deltaMinutesFromStandard)}
          </span>
        )}
      </div>

      {/* Thanh công cụ Admin */}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button
            type="button"
            disabled={actionLoading}
            onClick={onAddClick}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm người trực
          </button>

          {shift.peopleCount === 0 && (
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => runShiftAction(onQuickFill)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Điền từ danh sách nhân sự
            </button>
          )}

          <button
            type="button"
            disabled={actionLoading}
            onClick={() => runShiftAction(onCopyYesterday)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            <Copy className="h-3.5 w-3.5 text-blue-500" />
            Chép hôm qua
          </button>

          {onResetShiftTimes &&
            (shift.hasCustomDurations || shift.hasManualTimes) && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => runShiftAction(onResetShiftTimes)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-60"
                title="Đặt lại khung giờ ca này về chế độ tự động chia chuẩn"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Giờ tự động
              </button>
            )}

          {shift.peopleCount > 0 && (
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => runShiftAction(onClearShift)}
              className="ml-auto inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa ca
            </button>
          )}
        </div>
      )}

      {/* Danh sách các khung giờ trực */}
      <div className="divide-y divide-slate-100">
        {shift.slots.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              {isDay ? <Sun className="h-6 w-6" /> : <Moon className="h-6 w-6" />}
            </div>
            <p className="text-sm font-semibold text-slate-700">
              Chưa có phân công cho {shift.label}
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              {isAdmin
                ? "Nhấn 'Thêm người trực' hoặc 'Điền từ danh sách nhân sự' để bắt đầu xếp ca."
                : "Quản trị viên chưa cập nhật lịch phân công cho ca này."}
            </p>
          </div>
        ) : (
          shift.slots.map((slot, idx) => {
            const isLive = activeSlotId === slot._id;
            const isHighlighted =
              normalizedQuery.length > 0 &&
              (slot.personName.toLowerCase().includes(normalizedQuery) ||
                (slot.role || "").toLowerCase().includes(normalizedQuery) ||
                (slot.phone || "").toLowerCase().includes(normalizedQuery));
            const isDimmed = normalizedQuery.length > 0 && !isHighlighted;

            const isSlotBusy = busyId === slot._id;

            return (
              <div
                key={slot._id}
                className={`group flex flex-col gap-2.5 px-4 py-3.5 transition sm:flex-row sm:items-center sm:justify-between ${
                  isLive
                    ? "bg-emerald-50/70 ring-1 ring-inset ring-emerald-200"
                    : isHighlighted
                      ? "bg-blue-50/70"
                      : "hover:bg-slate-50/80"
                } ${isDimmed ? "opacity-35" : ""}`}
              >
                {/* Khung giờ & Thông tin người trực */}
                <div className="flex items-start gap-3">
                  {/* Cột thời gian */}
                  <div className="flex w-28 shrink-0 flex-col rounded-2xl border border-slate-200/80 bg-slate-50 px-2.5 py-2 text-center">
                    <div className="tabular-nums text-xs font-bold text-slate-900">
                      {slot.startTime}
                      {slot.startIsNextDay && (
                        <sup className="ml-0.5 text-[9px] text-indigo-600">
                          +1
                        </sup>
                      )}
                      {" – "}
                      {slot.endTime}
                      {slot.endIsNextDay && (
                        <sup className="ml-0.5 text-[9px] text-indigo-600">
                          +1
                        </sup>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                      <span
                        className={`rounded-full px-1.5 py-0.5 tabular-nums text-[10px] font-bold ${
                          slot.isEarlySlot
                            ? "bg-amber-100 text-amber-800"
                            : slot.deltaFromStandard > 0
                              ? "bg-orange-100 text-orange-800"
                              : slot.deltaFromStandard < 0
                                ? "bg-cyan-100 text-cyan-800"
                                : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {slot.durationLabel}
                      </span>
                      {slot.isEarlySlot && !slot.isManualTime && (
                        <span
                          title="Ca đầu khung 6h–9h (ít hơn 30 phút)"
                          className="rounded-full bg-amber-50 px-1 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-amber-200"
                        >
                          -30p
                        </span>
                      )}
                      {slot.isManualTime && (
                        <span
                          title="Giờ trực đã được chỉnh thủ công"
                          className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[9px] font-bold text-blue-700"
                        >
                          Thủ công
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Avatar + Tên + Vai trò + SĐT (bấm để mở thông tin & gọi SĐT / Zalo) */}
                  <button
                    type="button"
                    onClick={() => onPersonClick(slot, isLive)}
                    className="group/person min-w-0 flex-1 text-left"
                    title="Bấm xem thông tin & gọi SĐT / Zalo"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {slot.avatar ? (
                        <img
                          src={slot.avatar}
                          alt={slot.personName}
                          className={`h-7 w-7 shrink-0 rounded-full object-cover ring-2 ${
                            isLive
                              ? "ring-emerald-500"
                              : "ring-slate-200 group-hover/person:ring-blue-400"
                          }`}
                        />
                      ) : (
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                          {getInitials(slot.personName)}
                        </span>
                      )}
                      <span className="truncate text-sm font-bold text-slate-900 underline-offset-2 group-hover/person:text-blue-700 group-hover/person:underline">
                        {slot.personName}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                        #{idx + 1}
                      </span>
                      {isLive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse-soft" />
                          ĐANG TRỰC
                        </span>
                      )}
                    </div>

                    {(slot.role || slot.note) && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        {slot.role && (
                          <span className="font-medium text-slate-600">
                            {slot.role}
                          </span>
                        )}
                        {slot.note && (
                          <span className="italic text-slate-500">
                            • {slot.note}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                </div>

                {/* Nút thao tác Admin (chỉ hiện khi đăng nhập Admin) */}
                {isAdmin && (
                  <div className="flex shrink-0 items-center justify-end gap-1 pl-14 sm:pl-0">
                    <button
                      type="button"
                      disabled={idx === 0 || isSlotBusy}
                      onClick={() => handleMove(slot, "up")}
                      title="Đẩy lên ca trước"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === shift.slots.length - 1 || isSlotBusy}
                      onClick={() => handleMove(slot, "down")}
                      title="Đẩy xuống ca sau"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSlotBusy}
                      onClick={() => onEditClick(slot)}
                      title="Chỉnh sửa thông tin & giờ trực bằng tay"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-600 transition hover:bg-blue-50 disabled:opacity-40"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSlotBusy}
                      onClick={() => onRequestDeleteSlot(slot)}
                      title="Xóa phân công (chọn Ca Sáng, Ca Đêm hoặc cả 2 buổi)"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-red-200 bg-red-50/70 text-red-600 transition hover:bg-red-100 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
        {(shift.uncoveredMinutes ?? 0) > 0 &&
          shift.slots.length > 0 &&
          shift.uncoveredStartTime &&
          shift.uncoveredEndTime && (
            <div className="flex items-center justify-between gap-3 bg-red-50/80 px-4 py-3 text-xs font-semibold text-red-700">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
                <span>
                  Còn trống{" "}
                  <strong>
                    {formatClockVietnamese(shift.uncoveredStartTime)} –{" "}
                    {formatClockVietnamese(shift.uncoveredEndTime)}
                  </strong>{" "}
                  ({formatDuration(shift.uncoveredMinutes!)}) chưa có người trực
                  (không cộng vào ca đã/đang trực)
                </span>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={onAddClick}
                  className="shrink-0 rounded-xl bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-700"
                >
                  + Bổ sung
                </button>
              )}
            </div>
          )}
      </div>
    </section>
  );
}
