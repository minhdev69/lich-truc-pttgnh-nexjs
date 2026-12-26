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
  Sparkles,
  Copy,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Clock,
  RotateCcw,
} from "lucide-react";
import {
  formatClockVietnamese,
  formatDateDDMMYYYY,
  formatDelta,
  formatDuration,
  getVietnameseWeekdayLabel,
  type ComputedShiftSummary,
  type ComputedSlot,
  type ShiftType,
} from "@/lib/shift-calculator";
import type { DeleteSlotTarget } from "@/components/DeleteSlotModal";
import type { PersonContactTarget } from "@/components/PersonContactModal";

interface ScheduleTableViewProps {
  date: string;
  day: ComputedShiftSummary;
  night: ComputedShiftSummary;
  isAdmin: boolean;
  activeDaySlotId?: string | null;
  activeNightSlotId?: string | null;
  searchQuery: string;
  onAddClick: (shiftType: ShiftType) => void;
  onEditClick: (shiftType: ShiftType, slot: ComputedSlot) => void;
  onRequestDelete: (target: DeleteSlotTarget) => void;
  onPersonClick: (person: PersonContactTarget) => void;
  onMoveSlot: (slot: ComputedSlot, direction: "up" | "down") => Promise<void>;
  onMoveRowBoth: (
    daySlot: ComputedSlot,
    nightSlot: ComputedSlot,
    direction: "up" | "down"
  ) => Promise<void>;
  onQuickFill: (shiftType: ShiftType) => Promise<void>;
  onCopyYesterday: (shiftType?: ShiftType) => Promise<void>;
  onResetShiftTimes?: (shiftType?: ShiftType) => Promise<void>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function statusBadgeStyle(status: ComputedShiftSummary["status"]): string {
  switch (status) {
    case "standard":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "understaffed":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "overstaffed":
      return "border-cyan-200 bg-cyan-50 text-cyan-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-600";
  }
}

function renderStatusIcon(status: ComputedShiftSummary["status"]) {
  switch (status) {
    case "standard":
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />;
    case "understaffed":
      return <TrendingUp className="h-3.5 w-3.5 shrink-0 text-amber-600" />;
    case "overstaffed":
      return <TrendingDown className="h-3.5 w-3.5 shrink-0 text-cyan-600" />;
    default:
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-slate-500" />;
  }
}

export function ScheduleTableView({
  date,
  day,
  night,
  isAdmin,
  activeDaySlotId,
  activeNightSlotId,
  searchQuery,
  onAddClick,
  onEditClick,
  onRequestDelete,
  onPersonClick,
  onMoveSlot,
  onMoveRowBoth,
  onQuickFill,
  onCopyYesterday,
  onResetShiftTimes,
}: ScheduleTableViewProps) {
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const rowCount = Math.max(day.slots.length, night.slots.length);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const runAction = async (fn: () => Promise<void>) => {
    setActionLoading(true);
    try {
      await fn();
    } finally {
      setActionLoading(false);
    }
  };

  const weekdayLabel = getVietnameseWeekdayLabel(date);

  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm">
      {/* Header tóm tắt bảng lịch trực */}
      <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-4 py-4 text-white sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-blue-200">
              <span>Bảng lịch tuần tra • Chế độ bảng</span>
            </div>
            <h2 className="mt-0.5 text-base font-extrabold tracking-tight sm:text-lg">
              {weekdayLabel}, ngày {formatDateDDMMYYYY(date)}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-2xl bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 ring-1 ring-amber-400/30">
              <Sun className="h-3.5 w-3.5 text-amber-300" />
              <span className="tabular-nums">
                Sáng: {day.peopleCount}/{day.standardPeopleCount}
              </span>
              {day.peopleCount > 0 && (
                <span className="text-amber-200/90">
                  ({day.averageDurationLabel})
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 rounded-2xl bg-indigo-500/25 px-3 py-1.5 text-xs font-semibold text-indigo-100 ring-1 ring-indigo-300/30">
              <Moon className="h-3.5 w-3.5 text-indigo-200" />
              <span className="tabular-nums">
                Đêm: {night.peopleCount}/{night.standardPeopleCount}
              </span>
              {night.peopleCount > 0 && (
                <span className="text-indigo-200/90">
                  ({night.averageDurationLabel})
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dải trạng thái cân bằng giờ của 2 ca */}
      <div className="grid grid-cols-1 gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 sm:grid-cols-2 sm:px-6">
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-1.5 text-xs font-medium ${statusBadgeStyle(
            day.status
          )}`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {renderStatusIcon(day.status)}
            <span className="truncate">
              <strong>Ca Sáng:</strong> {day.statusMessage}
            </span>
          </div>
          {day.peopleCount > 0 && (
            <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 tabular-nums text-[10px] font-bold">
              {formatDelta(day.deltaMinutesFromStandard)}
            </span>
          )}
        </div>
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-1.5 text-xs font-medium ${statusBadgeStyle(
            night.status
          )}`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {renderStatusIcon(night.status)}
            <span className="truncate">
              <strong>Ca Đêm:</strong> {night.statusMessage}
            </span>
          </div>
          {night.peopleCount > 0 && (
            <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 tabular-nums text-[10px] font-bold">
              {formatDelta(night.deltaMinutesFromStandard)}
            </span>
          )}
        </div>
      </div>

      {/* Thanh công cụ nhanh cho Admin */}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-white px-4 py-2.5 sm:px-6">
          <button
            type="button"
            disabled={actionLoading}
            onClick={() => onAddClick("day")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-600 disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm Ca Sáng
          </button>
          <button
            type="button"
            disabled={actionLoading}
            onClick={() => onAddClick("night")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm Ca Đêm
          </button>

          {(day.peopleCount === 0 || night.peopleCount === 0) && (
            <button
              type="button"
              disabled={actionLoading}
              onClick={() =>
                runAction(async () => {
                  if (day.peopleCount === 0) await onQuickFill("day");
                  if (night.peopleCount === 0) await onQuickFill("night");
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Điền từ danh sách nhân sự
            </button>
          )}

          <button
            type="button"
            disabled={actionLoading}
            onClick={() => runAction(() => onCopyYesterday())}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            <Copy className="h-3.5 w-3.5 text-blue-500" />
            Chép hôm qua (cả 2 ca)
          </button>

          {onResetShiftTimes &&
            (day.hasCustomDurations ||
              day.hasManualTimes ||
              night.hasCustomDurations ||
              night.hasManualTimes) && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => runAction(() => onResetShiftTimes())}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-60"
                title="Đặt lại toàn bộ khung giờ về chế độ tự động chia chuẩn"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Đặt lại giờ tự động
              </button>
            )}
        </div>
      )}

      {/* Bảng lịch trực chính (kiểu bảng mẫu Lịch Tuần Tra) */}
      {rowCount === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Clock className="h-6 w-6" />
          </div>
          <p className="text-sm font-bold text-slate-700">
            Chưa có phân công lịch trực cho ngày {formatDateDDMMYYYY(date)}
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            {isAdmin
              ? "Bạn có thể nhấn 'Điền từ danh sách nhân sự', 'Chép hôm qua', hoặc dùng nút 'Xoay vòng tuần' ở thanh công cụ phía trên."
              : "Quản trị viên chưa cập nhật lịch phân công cho ngày này."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/90 text-xs font-bold text-slate-700">
                <th
                  rowSpan={2}
                  className="w-14 border-r border-slate-200 px-3 py-2.5 text-center"
                >
                  TT
                </th>
                <th
                  rowSpan={2}
                  className="border-r border-slate-200 px-4 py-2.5"
                >
                  Họ và tên
                </th>
                <th
                  colSpan={2}
                  className="border-b border-slate-200 px-3 py-1.5 text-center"
                >
                  Thời gian
                </th>
                {isAdmin && (
                  <th
                    rowSpan={2}
                    className="w-36 border-l border-slate-200 px-3 py-2.5 text-center"
                  >
                    Thao tác
                  </th>
                )}
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                <th className="border-r border-slate-200 px-3 py-1.5 text-center">
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <Sun className="h-3.5 w-3.5" />
                    Ca Sáng (06h – 18h)
                  </span>
                </th>
                <th className="px-3 py-1.5 text-center">
                  <span className="inline-flex items-center gap-1 text-indigo-700">
                    <Moon className="h-3.5 w-3.5" />
                    Ca Đêm (18h – 06h)
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 text-sm">
              {Array.from({ length: rowCount }, (_, idx) => {
                const daySlot = day.slots[idx];
                const nightSlot = night.slots[idx];
                const samePerson = Boolean(
                  daySlot &&
                    nightSlot &&
                    daySlot.personName === nightSlot.personName
                );
                const primarySlot = daySlot || nightSlot;
                const isEarlyRow = Boolean(
                  daySlot?.isEarlySlot || nightSlot?.isEarlySlot
                );
                const isDayLive = Boolean(
                  daySlot && activeDaySlotId === daySlot._id
                );
                const isNightLive = Boolean(
                  nightSlot && activeNightSlotId === nightSlot._id
                );
                const isRowLive = isDayLive || isNightLive;

                const haystacks = [
                  daySlot?.personName,
                  daySlot?.phone,
                  daySlot?.role,
                  nightSlot?.personName,
                  nightSlot?.phone,
                  nightSlot?.role,
                ]
                  .filter(Boolean)
                  .join(" ")
                  .toLowerCase();

                const isHighlighted =
                  normalizedQuery.length > 0 &&
                  haystacks.includes(normalizedQuery);
                const isDimmed = normalizedQuery.length > 0 && !isHighlighted;
                const isRowBusy = busyRow === idx;

                return (
                  <tr
                    key={`${daySlot?._id || "no-day"}_${nightSlot?._id || "no-night"}_${idx}`}
                    className={`transition ${
                      isRowLive
                        ? "bg-emerald-50/80"
                        : isHighlighted
                          ? "bg-blue-50/70"
                          : isEarlyRow
                            ? "bg-amber-50/25 hover:bg-amber-50/50"
                            : "hover:bg-slate-50/80"
                    } ${isDimmed ? "opacity-35" : ""}`}
                  >
                    {/* Cột TT */}
                    <td className="border-r border-slate-200/70 px-3 py-3 text-center align-middle">
                      <div className="flex flex-col items-center gap-1">
                        <span className="tabular-nums text-sm font-bold text-slate-800">
                          {idx + 1}
                        </span>
                        {isEarlyRow && (
                          <span
                            title="Ca đầu khung 6h–9h (ít hơn 30 phút so với các ca sau)"
                            className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800"
                          >
                            -30p
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Cột Họ và tên (bấm vào tên để xem thông tin & gọi SĐT / Zalo) */}
                    <td className="border-r border-slate-200/70 px-4 py-3 align-middle">
                      {samePerson || !daySlot || !nightSlot ? (
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              primarySlot &&
                              onPersonClick({
                                personName: primarySlot.personName,
                                phone: primarySlot.phone,
                                role: primarySlot.role,
                                note: primarySlot.note,
                                avatar: primarySlot.avatar,
                                date,
                                daySlot: daySlot || null,
                                nightSlot: nightSlot || null,
                                isLive: isRowLive,
                              })
                            }
                            className="group flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            title="Bấm xem thông tin & gọi SĐT / Zalo"
                          >
                            {primarySlot?.avatar ? (
                              <img
                                src={primarySlot.avatar}
                                alt={primarySlot.personName}
                                className={`h-8 w-8 shrink-0 rounded-full object-cover ring-2 ${
                                  isRowLive
                                    ? "ring-emerald-500"
                                    : "ring-slate-200 group-hover:ring-blue-400"
                                }`}
                              />
                            ) : (
                              <span
                                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
                                  isRowLive ? "bg-emerald-600" : "bg-slate-800"
                                }`}
                              >
                                {getInitials(primarySlot?.personName || "")}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-slate-900 underline-offset-2 group-hover:text-blue-700 group-hover:underline">
                                  {primarySlot?.personName}
                                </span>
                                {!daySlot && (
                                  <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                    Chỉ Ca Đêm
                                  </span>
                                )}
                                {!nightSlot && (
                                  <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                                    Chỉ Ca Sáng
                                  </span>
                                )}
                                {isRowLive && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse-soft" />
                                    ĐANG TRỰC
                                  </span>
                                )}
                              </div>
                              {primarySlot?.note && (
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                                  <span className="italic">
                                    • {primarySlot.note}
                                  </span>
                                </div>
                              )}
                            </div>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onPersonClick({
                                personName: daySlot.personName,
                                phone: daySlot.phone,
                                role: daySlot.role,
                                note: daySlot.note,
                                avatar: daySlot.avatar,
                                date,
                                daySlot,
                                nightSlot: null,
                                isLive: isDayLive,
                              })
                            }
                            className="group flex flex-wrap items-center gap-1.5 text-left text-xs"
                            title="Xem thông tin & gọi SĐT / Zalo"
                          >
                            {daySlot.avatar && (
                              <img
                                src={daySlot.avatar}
                                alt={daySlot.personName}
                                className="h-5 w-5 rounded-full object-cover ring-1 ring-amber-300"
                              />
                            )}
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">
                              Sáng
                            </span>
                            <span className="font-bold text-slate-900 group-hover:text-blue-700 group-hover:underline">
                              {daySlot.personName}
                            </span>
                            {isDayLive && (
                              <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                ĐANG TRỰC
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onPersonClick({
                                personName: nightSlot.personName,
                                phone: nightSlot.phone,
                                role: nightSlot.role,
                                note: nightSlot.note,
                                avatar: nightSlot.avatar,
                                date,
                                daySlot: null,
                                nightSlot,
                                isLive: isNightLive,
                              })
                            }
                            className="group flex flex-wrap items-center gap-1.5 text-left text-xs"
                            title="Xem thông tin & gọi SĐT / Zalo"
                          >
                            {nightSlot.avatar && (
                              <img
                                src={nightSlot.avatar}
                                alt={nightSlot.personName}
                                className="h-5 w-5 rounded-full object-cover ring-1 ring-indigo-300"
                              />
                            )}
                            <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-bold text-indigo-800">
                              Đêm
                            </span>
                            <span className="font-bold text-slate-900 group-hover:text-blue-700 group-hover:underline">
                              {nightSlot.personName}
                            </span>
                            {isNightLive && (
                              <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                ĐANG TRỰC
                              </span>
                            )}
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Cột Thời gian Ca Sáng */}
                    <td
                      className={`border-r border-slate-200/70 px-3 py-3 text-center align-middle ${
                        isDayLive ? "bg-emerald-100/70" : ""
                      }`}
                    >
                      {daySlot ? (
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center gap-1.5">
                            <span className="tabular-nums text-sm font-bold text-slate-900">
                              {formatClockVietnamese(daySlot.startTime)} –{" "}
                              {formatClockVietnamese(daySlot.endTime)}
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => onEditClick("day", daySlot)}
                                title="Chỉnh sửa Ca Sáng (tên, giờ trực bằng tay...)"
                                className="rounded-md p-1 text-slate-400 transition hover:bg-amber-100 hover:text-amber-700"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-center gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 tabular-nums text-[10px] font-bold ${
                                daySlot.isEarlySlot
                                  ? "bg-amber-100 text-amber-800"
                                  : daySlot.deltaFromStandard > 0
                                    ? "bg-orange-100 text-orange-800"
                                    : daySlot.deltaFromStandard < 0
                                      ? "bg-cyan-100 text-cyan-800"
                                      : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {daySlot.durationLabel}
                            </span>
                            {daySlot.isManualTime && (
                              <span
                                title="Giờ trực đã được chỉnh thủ công"
                                className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[9px] font-bold text-blue-700"
                              >
                                Thủ công
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>

                    {/* Cột Thời gian Ca Đêm */}
                    <td
                      className={`px-3 py-3 text-center align-middle ${
                        isNightLive ? "bg-emerald-100/70" : ""
                      }`}
                    >
                      {nightSlot ? (
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center gap-1.5">
                            <span className="tabular-nums text-sm font-bold text-slate-900">
                              {formatClockVietnamese(nightSlot.startTime)} –{" "}
                              {formatClockVietnamese(nightSlot.endTime)}
                              {nightSlot.endIsNextDay && (
                                <sup className="ml-0.5 text-[9px] font-semibold text-indigo-600">
                                  +1
                                </sup>
                              )}
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => onEditClick("night", nightSlot)}
                                title="Chỉnh sửa Ca Đêm (tên, giờ trực bằng tay...)"
                                className="rounded-md p-1 text-slate-400 transition hover:bg-indigo-100 hover:text-indigo-700"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-center gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 tabular-nums text-[10px] font-bold ${
                                nightSlot.isEarlySlot
                                  ? "bg-indigo-100 text-indigo-800"
                                  : nightSlot.deltaFromStandard > 0
                                    ? "bg-orange-100 text-orange-800"
                                    : nightSlot.deltaFromStandard < 0
                                      ? "bg-cyan-100 text-cyan-800"
                                      : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {nightSlot.durationLabel}
                            </span>
                            {nightSlot.isManualTime && (
                              <span
                                title="Giờ trực đã được chỉnh thủ công"
                                className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[9px] font-bold text-blue-700"
                              >
                                Thủ công
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>

                    {/* Cột Thao tác Admin */}
                    {isAdmin && (
                      <td className="border-l border-slate-200/70 px-2.5 py-3 text-center align-middle">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0 || isRowBusy}
                            onClick={async () => {
                              setBusyRow(idx);
                              try {
                                if (samePerson && daySlot && nightSlot) {
                                  await onMoveRowBoth(daySlot, nightSlot, "up");
                                } else if (daySlot) {
                                  await onMoveSlot(daySlot, "up");
                                } else if (nightSlot) {
                                  await onMoveSlot(nightSlot, "up");
                                }
                              } finally {
                                setBusyRow(null);
                              }
                            }}
                            title="Đẩy lên ca trước"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === rowCount - 1 || isRowBusy}
                            onClick={async () => {
                              setBusyRow(idx);
                              try {
                                if (samePerson && daySlot && nightSlot) {
                                  await onMoveRowBoth(
                                    daySlot,
                                    nightSlot,
                                    "down"
                                  );
                                } else if (daySlot) {
                                  await onMoveSlot(daySlot, "down");
                                } else if (nightSlot) {
                                  await onMoveSlot(nightSlot, "down");
                                }
                              } finally {
                                setBusyRow(null);
                              }
                            }}
                            title="Đẩy xuống ca sau"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => {
                              if (daySlot) onEditClick("day", daySlot);
                              else if (nightSlot)
                                onEditClick("night", nightSlot);
                            }}
                            title="Chỉnh sửa"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-600 transition hover:bg-blue-50 disabled:opacity-40"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() =>
                              onRequestDelete({
                                date,
                                daySlot: daySlot || null,
                                nightSlot: nightSlot || null,
                                daySlots: day.slots,
                                nightSlots: night.slots,
                                dayPeopleCount: day.peopleCount,
                                nightPeopleCount: night.peopleCount,
                              })
                            }
                            title="Chọn xóa Ca Sáng, Ca Đêm hoặc cả 2 buổi"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-red-200 bg-red-50/70 text-red-600 transition hover:bg-red-100 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {((day.uncoveredMinutes ?? 0) > 0 && day.slots.length > 0) ||
              ((night.uncoveredMinutes ?? 0) > 0 && night.slots.length > 0) ? (
                <tr className="bg-red-50/70 text-xs font-semibold text-red-700">
                  <td className="border-r border-slate-200/70 px-3 py-2.5 text-center">
                    <AlertTriangle className="mx-auto h-4 w-4 text-red-500" />
                  </td>
                  <td className="border-r border-slate-200/70 px-4 py-2.5">
                    Khung giờ trống chưa có người trực (giữ nguyên ca đã/đang trực)
                  </td>
                  <td className="border-r border-slate-200/70 px-3 py-2.5 text-center tabular-nums">
                    {(day.uncoveredMinutes ?? 0) > 0 &&
                    day.slots.length > 0 &&
                    day.uncoveredStartTime &&
                    day.uncoveredEndTime ? (
                      <span>
                        {formatClockVietnamese(day.uncoveredStartTime)} –{" "}
                        {formatClockVietnamese(day.uncoveredEndTime)} (
                        {formatDuration(day.uncoveredMinutes!)})
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center tabular-nums">
                    {(night.uncoveredMinutes ?? 0) > 0 &&
                    night.slots.length > 0 &&
                    night.uncoveredStartTime &&
                    night.uncoveredEndTime ? (
                      <span>
                        {formatClockVietnamese(night.uncoveredStartTime)} –{" "}
                        {formatClockVietnamese(night.uncoveredEndTime)} (
                        {formatDuration(night.uncoveredMinutes!)})
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="border-l border-slate-200/70 px-2.5 py-2.5 text-center">
                      <span className="text-[11px] font-bold text-red-600">
                        Cần bổ sung
                      </span>
                    </td>
                  )}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
