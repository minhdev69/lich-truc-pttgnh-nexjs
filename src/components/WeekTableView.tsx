"use client";

import { useMemo, useState } from "react";
import {
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  FileDown,
  RotateCw,
  CalendarDays,
  UserCheck,
  X,
  Trash2,
} from "lucide-react";
import {
  addDaysToDateString,
  formatClockVietnamese,
  formatDateDDMMYYYY,
  getDayOfWeekUTC,
  getMondayOfWeek,
  type ComputedSlot,
} from "@/lib/shift-calculator";
import type { ActiveNowInfo, WeekScheduleItem } from "@/components/types";

interface WeekTableViewProps {
  startDate: string;
  items: WeekScheduleItem[];
  loading: boolean;
  todayVN: string;
  selectedDate: string;
  activeNow?: ActiveNowInfo | null;
  searchQuery?: string;
  isAdmin?: boolean;
  showNavHeader?: boolean;
  onChangeStartDate?: (newStartDate: string) => void;
  onSelectDate: (date: string) => void;
  onOpenRotateModal?: () => void;
  onClearWeek?: (weekStartDate: string) => Promise<void> | void;
}

const SHORT_WEEKDAYS: Record<number, string> = {
  0: "CN",
  1: "T2",
  2: "T3",
  3: "T4",
  4: "T5",
  5: "T6",
  6: "T7",
};

function formatCompactRange(slot: ComputedSlot): string {
  const s = formatClockVietnamese(slot.startTime).replace(/h00$/, "h");
  const e = formatClockVietnamese(slot.endTime).replace(/h00$/, "h");
  return `${s}–${e}`;
}

function formatFullRange(slot: ComputedSlot): string {
  return `${formatClockVietnamese(slot.startTime)}–${formatClockVietnamese(slot.endTime)}`;
}

function shortenNameForChip(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return fullName;
  return parts.slice(-2).join(" ");
}

export function WeekTableView({
  startDate,
  items,
  loading,
  todayVN,
  selectedDate,
  activeNow,
  searchQuery = "",
  isAdmin = false,
  showNavHeader = true,
  onChangeStartDate,
  onSelectDate,
  onOpenRotateModal,
  onClearWeek,
}: WeekTableViewProps) {
  const [shiftFilter, setShiftFilter] = useState<"both" | "day" | "night">(
    "both"
  );
  const [pickedPerson, setPickedPerson] = useState<string>("");

  const endDate = addDaysToDateString(startDate, Math.max(items.length - 1, 6));

  const maxRows = useMemo(() => {
    let max = 0;
    for (const item of items) {
      if (shiftFilter === "day") {
        max = Math.max(max, item.day.slots.length);
      } else if (shiftFilter === "night") {
        max = Math.max(max, item.night.slots.length);
      } else {
        max = Math.max(max, item.day.slots.length, item.night.slots.length);
      }
    }
    return max;
  }, [items, shiftFilter]);

  // Danh sách nhân sự duy nhất trong tuần để người xem bấm lọc nhanh ca của mình
  const uniquePeople = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      for (const s of item.day.slots) set.add(s.personName);
      for (const s of item.night.slots) set.add(s.personName);
    }
    return Array.from(set);
  }, [items]);

  // Khung giờ chuẩn phổ biến nhất của từng hàng (để giữ bảng tinh gọn, chỉ hiện giờ riêng khi ngày đó khác)
  const commonRowMeta = useMemo(() => {
    return Array.from({ length: maxRows }, (_, rowIdx) => {
      const dayFreq = new Map<string, number>();
      const nightFreq = new Map<string, number>();

      for (const item of items) {
        const d = item.day.slots[rowIdx];
        const n = item.night.slots[rowIdx];
        if (d) {
          const key = formatCompactRange(d);
          dayFreq.set(key, (dayFreq.get(key) || 0) + 1);
        }
        if (n) {
          const key = formatCompactRange(n);
          nightFreq.set(key, (nightFreq.get(key) || 0) + 1);
        }
      }

      const topKey = (m: Map<string, number>) => {
        let best = "";
        let bestCount = 0;
        for (const [k, c] of m.entries()) {
          if (c > bestCount) {
            best = k;
            bestCount = c;
          }
        }
        return best;
      };

      return {
        commonDayRange: topKey(dayFreq),
        commonNightRange: topKey(nightFreq),
      };
    });
  }, [items, maxRows]);

  const effectiveHighlight = (pickedPerson || searchQuery).trim().toLowerCase();

  // Tóm tắt nhanh lịch 7 ngày của người đang chọn lọc
  const pickedPersonSummary = useMemo(() => {
    if (!pickedPerson) return [];
    const target = pickedPerson.toLowerCase();
    return items.map((item) => {
      const dow = SHORT_WEEKDAYS[getDayOfWeekUTC(item.date)] || "";
      const [, mm, dd] = item.date.split("-");
      const dSlot = item.day.slots.find(
        (s) => s.personName.toLowerCase() === target
      );
      const nSlot = item.night.slots.find(
        (s) => s.personName.toLowerCase() === target
      );
      return {
        date: item.date,
        label: `${dow} ${dd}/${mm}`,
        dayText: dSlot ? formatFullRange(dSlot) : null,
        nightText: nSlot ? formatFullRange(nSlot) : null,
      };
    });
  }, [items, pickedPerson]);

  const matchesHighlight = (name?: string | null) =>
    Boolean(
      effectiveHighlight &&
        name &&
        name.toLowerCase().includes(effectiveHighlight)
    );

  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm">
      {/* Header điều hướng tuần (khi hiển thị độc lập) */}
      {showNavHeader && (
        <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-4 py-3.5 text-white sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/15">
                <CalendarDays className="h-4.5 w-4.5 text-sky-200" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200">
                  Bảng lịch cả tuần (tinh gọn)
                </div>
                <h2 className="tabular-nums text-sm font-extrabold sm:text-base">
                  {formatDateDDMMYYYY(startDate)} – {formatDateDDMMYYYY(endDate)}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={`/api/schedules/export-docx?startDate=${startDate}&days=7`}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 px-2.5 py-1.5 text-xs font-bold text-emerald-100 ring-1 ring-emerald-400/35 transition hover:bg-emerald-500/30"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Xuất</span> .docx
              </a>
              {isAdmin && onOpenRotateModal && (
                <button
                  type="button"
                  onClick={onOpenRotateModal}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-500/30 px-2.5 py-1.5 text-xs font-bold text-blue-100 ring-1 ring-blue-300/35 transition hover:bg-blue-500/45"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Xoay vòng
                </button>
              )}
              {isAdmin && onClearWeek && (
                <button
                  type="button"
                  onClick={() => onClearWeek(startDate)}
                  className="inline-flex items-center gap-1 rounded-xl bg-red-500/25 px-2.5 py-1.5 text-xs font-bold text-red-100 ring-1 ring-red-400/40 transition hover:bg-red-500/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa tuần
                </button>
              )}
              {onChangeStartDate && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeStartDate(addDaysToDateString(startDate, -7))
                    }
                    title="Tuần trước"
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeStartDate(getMondayOfWeek(todayVN))}
                    className="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    Tuần này
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeStartDate(addDaysToDateString(startDate, 7))
                    }
                    title="Tuần sau"
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Thanh bộ lọc ca & bấm nhanh tên mình để soi lịch cả tuần */}
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-200/70 p-0.5 text-[11px] font-bold">
            {(
              [
                { id: "both", label: "Sáng & Đêm" },
                { id: "day", label: "Chỉ Ca Sáng" },
                { id: "night", label: "Chỉ Ca Đêm" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setShiftFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  shiftFilter === opt.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] text-slate-500">
            Bấm vào ngày để xem chi tiết • Bấm tên bên dưới để soi nhanh lịch
            trực
          </span>
        </div>

        {/* Chip chọn nhanh nhân sự để soi lịch 7 ngày */}
        {uniquePeople.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-500">
              <UserCheck className="h-3.5 w-3.5 text-blue-600" />
              Soi nhanh:
            </span>
            {pickedPerson && (
              <button
                type="button"
                onClick={() => setPickedPerson("")}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <X className="h-3 w-3" />
                Bỏ chọn
              </button>
            )}
            {uniquePeople.map((person) => {
              const active = pickedPerson === person;
              return (
                <button
                  key={person}
                  type="button"
                  onClick={() => setPickedPerson(active ? "" : person)}
                  title={person}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "bg-blue-600 text-white shadow-xs"
                      : "border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  {shortenNameForChip(person)}
                </button>
              );
            })}
          </div>
        )}

        {/* Dải tóm tắt nhanh lịch cả tuần cho người vừa bấm chọn */}
        {pickedPerson && pickedPersonSummary.length > 0 && (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/80 px-3 py-2 text-xs">
            <div className="mb-1.5 font-bold text-blue-900">
              Lịch tuần của {pickedPerson}:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pickedPersonSummary.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => onSelectDate(d.date)}
                  className="rounded-xl border border-blue-200 bg-white px-2.5 py-1 text-left text-[11px] transition hover:bg-blue-100/60"
                >
                  <div className="font-bold text-slate-800">{d.label}</div>
                  {d.dayText || d.nightText ? (
                    <div className="tabular-nums text-[10px] text-slate-600">
                      {d.dayText && (
                        <span className="text-amber-700">☀ {d.dayText}</span>
                      )}
                      {d.dayText && d.nightText && " • "}
                      {d.nightText && (
                        <span className="text-indigo-700">☾ {d.nightText}</span>
                      )}
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-400">Nghỉ</div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Nội dung bảng ma trận 7 ngày */}
      {loading ? (
        <div className="p-5">
          <div className="h-80 animate-pulse rounded-2xl bg-slate-100" />
        </div>
      ) : maxRows === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-bold text-slate-700">
            Tuần {formatDateDDMMYYYY(startDate)} – {formatDateDDMMYYYY(endDate)}{" "}
            chưa có dữ liệu lịch trực
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isAdmin
              ? "Bấm 'Xoay vòng' để tự động tạo lịch cả tuần từ Chủ nhật tuần trước."
              : "Chọn tuần khác hoặc chờ quản trị viên cập nhật lịch trực."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100/90 text-[11px] font-bold text-slate-700">
                <th className="sticky left-0 z-10 w-28 border-r border-slate-200 bg-slate-100 px-2.5 py-2.5 text-center shadow-[1px_0_0_0_rgba(226,232,240,1)]">
                  TT / Giờ
                </th>
                {items.map((item) => {
                  const dow = SHORT_WEEKDAYS[getDayOfWeekUTC(item.date)] || "";
                  const [, mm, dd] = item.date.split("-");
                  const isToday = item.date === todayVN;
                  const isSelected = item.date === selectedDate;
                  const dayMismatch =
                    item.day.peopleCount !== item.night.peopleCount;
                  const countBadge =
                    shiftFilter === "day"
                      ? `${item.day.peopleCount}n`
                      : shiftFilter === "night"
                        ? `${item.night.peopleCount}n`
                        : dayMismatch
                          ? `${item.day.peopleCount}/${item.night.peopleCount}`
                          : `${item.day.peopleCount}n`;

                  return (
                    <th
                      key={item.date}
                      className={`border-r border-slate-200/80 px-2 py-2 text-center last:border-r-0 ${
                        isToday
                          ? "bg-blue-600 text-white"
                          : isSelected
                            ? "bg-blue-50 text-blue-800"
                            : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectDate(item.date)}
                        className="flex w-full flex-col items-center gap-0.5 transition hover:opacity-85"
                        title={`Xem chi tiết ngày ${dd}/${mm}`}
                      >
                        <span className="text-[11px] font-extrabold uppercase">
                          {dow} • {dd}/{mm}
                        </span>
                        <span
                          className={`tabular-nums rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
                            isToday
                              ? "bg-white/20 text-white"
                              : item.day.peopleCount === 0 &&
                                  item.night.peopleCount === 0
                                ? "bg-slate-200 text-slate-500"
                                : item.day.peopleCount < 9 ||
                                    item.night.peopleCount < 9
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {isToday ? `Hôm nay • ${countBadge}` : countBadge}
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200/75 text-xs">
              {Array.from({ length: maxRows }, (_, rowIdx) => {
                const { commonDayRange, commonNightRange } =
                  commonRowMeta[rowIdx] || {
                    commonDayRange: "",
                    commonNightRange: "",
                  };

                return (
                  <tr
                    key={rowIdx}
                    className={
                      rowIdx % 2 === 0 ? "bg-white" : "bg-slate-50/45"
                    }
                  >
                    {/* Cột cố định bên trái: Số thứ tự & khung giờ chung */}
                    <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50/95 px-2 py-2 text-center align-middle shadow-[1px_0_0_0_rgba(226,232,240,1)]">
                      <div className="tabular-nums text-[11px] font-extrabold text-slate-800">
                        #{rowIdx + 1}
                      </div>
                      {(shiftFilter === "both" || shiftFilter === "day") &&
                        commonDayRange && (
                          <div className="mt-0.5 flex items-center justify-center gap-0.5 tabular-nums text-[10px] font-semibold text-amber-700">
                            <Sun className="h-2.5 w-2.5 shrink-0" />
                            <span>{commonDayRange}</span>
                          </div>
                        )}
                      {(shiftFilter === "both" || shiftFilter === "night") &&
                        commonNightRange && (
                          <div className="flex items-center justify-center gap-0.5 tabular-nums text-[10px] font-semibold text-indigo-700">
                            <Moon className="h-2.5 w-2.5 shrink-0" />
                            <span>{commonNightRange}</span>
                          </div>
                        )}
                    </td>

                    {/* 7 ô ngày T2 -> CN */}
                    {items.map((item) => {
                      const dSlot = item.day.slots[rowIdx];
                      const nSlot = item.night.slots[rowIdx];
                      const isToday = item.date === todayVN;

                      const isDayLive = Boolean(
                        dSlot &&
                          activeNow?.date === item.date &&
                          activeNow.shiftType === "day" &&
                          activeNow.slot._id === dSlot._id
                      );
                      const isNightLive = Boolean(
                        nSlot &&
                          activeNow?.date === item.date &&
                          activeNow.shiftType === "night" &&
                          activeNow.slot._id === nSlot._id
                      );
                      const isLive =
                        (shiftFilter !== "night" && isDayLive) ||
                        (shiftFilter !== "day" && isNightLive);

                      const dRange = dSlot ? formatCompactRange(dSlot) : "";
                      const nRange = nSlot ? formatCompactRange(nSlot) : "";
                      const dayDiffTime = Boolean(
                        dSlot && dRange !== commonDayRange
                      );
                      const nightDiffTime = Boolean(
                        nSlot && nRange !== commonNightRange
                      );

                      // Xác định nội dung hiển thị theo bộ lọc ca
                      if (shiftFilter === "day") {
                        const hit = matchesHighlight(dSlot?.personName);
                        const dim = Boolean(effectiveHighlight && !hit);
                        return (
                          <td
                            key={item.date}
                            onClick={() => onSelectDate(item.date)}
                            className={`cursor-pointer border-r border-slate-200/70 px-2 py-2 text-center align-middle transition last:border-r-0 ${
                              isLive
                                ? "bg-emerald-100/90 ring-1 ring-inset ring-emerald-400"
                                : hit
                                  ? "bg-blue-100/90 ring-1 ring-inset ring-blue-400"
                                  : isToday
                                    ? "bg-blue-50/35 hover:bg-blue-50/70"
                                    : "hover:bg-slate-100/70"
                            } ${dim ? "opacity-30" : ""}`}
                          >
                            {dSlot ? (
                              <div className="flex flex-col items-center gap-0.5">
                                <span className="font-semibold leading-snug text-slate-900">
                                  {dSlot.personName}
                                </span>
                                {dayDiffTime && (
                                  <span className="tabular-nums rounded bg-amber-100 px-1 py-0.2 text-[9px] font-bold text-amber-800">
                                    {dRange}
                                  </span>
                                )}
                                {isLive && (
                                  <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[8px] font-bold text-white">
                                    TRỰC
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      }

                      if (shiftFilter === "night") {
                        const hit = matchesHighlight(nSlot?.personName);
                        const dim = Boolean(effectiveHighlight && !hit);
                        return (
                          <td
                            key={item.date}
                            onClick={() => onSelectDate(item.date)}
                            className={`cursor-pointer border-r border-slate-200/70 px-2 py-2 text-center align-middle transition last:border-r-0 ${
                              isLive
                                ? "bg-emerald-100/90 ring-1 ring-inset ring-emerald-400"
                                : hit
                                  ? "bg-blue-100/90 ring-1 ring-inset ring-blue-400"
                                  : isToday
                                    ? "bg-blue-50/35 hover:bg-blue-50/70"
                                    : "hover:bg-slate-100/70"
                            } ${dim ? "opacity-30" : ""}`}
                          >
                            {nSlot ? (
                              <div className="flex flex-col items-center gap-0.5">
                                <span className="font-semibold leading-snug text-slate-900">
                                  {nSlot.personName}
                                </span>
                                {nightDiffTime && (
                                  <span className="tabular-nums rounded bg-indigo-100 px-1 py-0.2 text-[9px] font-bold text-indigo-800">
                                    {nRange}
                                  </span>
                                )}
                                {isLive && (
                                  <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[8px] font-bold text-white">
                                    TRỰC
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      }

                      // Chế độ xem cả Sáng & Đêm (mặc định, cực gọn khi 2 ca cùng người)
                      const samePerson = Boolean(
                        dSlot && nSlot && dSlot.personName === nSlot.personName
                      );
                      const hit =
                        matchesHighlight(dSlot?.personName) ||
                        matchesHighlight(nSlot?.personName);
                      const dim = Boolean(effectiveHighlight && !hit);

                      return (
                        <td
                          key={item.date}
                          onClick={() => onSelectDate(item.date)}
                          className={`cursor-pointer border-r border-slate-200/70 px-2 py-2 text-center align-middle transition last:border-r-0 ${
                            isLive
                              ? "bg-emerald-100/90 ring-1 ring-inset ring-emerald-400"
                              : hit
                                ? "bg-blue-100/90 ring-1 ring-inset ring-blue-400"
                                : isToday
                                  ? "bg-blue-50/35 hover:bg-blue-50/70"
                                  : "hover:bg-slate-100/70"
                          } ${dim ? "opacity-30" : ""}`}
                        >
                          {!dSlot && !nSlot ? (
                            <span className="text-slate-300">—</span>
                          ) : samePerson && dSlot && nSlot ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="font-semibold leading-snug text-slate-900">
                                {dSlot.personName}
                              </span>
                              {(dayDiffTime || nightDiffTime) && (
                                <span className="tabular-nums rounded bg-amber-100 px-1 py-0.2 text-[9px] font-bold text-amber-800">
                                  {dRange} / {nRange}
                                </span>
                              )}
                              {isLive && (
                                <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[8px] font-bold text-white">
                                  ĐANG TRỰC
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-1 text-[11px]">
                              {dSlot && (
                                <div className="flex flex-col items-center">
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-900">
                                    <Sun className="h-2.5 w-2.5 shrink-0 text-amber-500" />
                                    {dSlot.personName}
                                  </span>
                                  {dayDiffTime && (
                                    <span className="tabular-nums text-[9px] text-amber-700">
                                      {dRange}
                                    </span>
                                  )}
                                </div>
                              )}
                              {nSlot && (
                                <div className="flex flex-col items-center">
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-indigo-900">
                                    <Moon className="h-2.5 w-2.5 shrink-0 text-indigo-500" />
                                    {nSlot.personName}
                                  </span>
                                  {nightDiffTime && (
                                    <span className="tabular-nums text-[9px] text-indigo-700">
                                      {nRange}
                                    </span>
                                  )}
                                </div>
                              )}
                              {isLive && (
                                <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[8px] font-bold text-white">
                                  ĐANG TRỰC
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
