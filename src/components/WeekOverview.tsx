"use client";

import { useEffect, useState } from "react";
import {
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  FileDown,
  RefreshCw,
  Table2,
  LayoutGrid,
  Trash2,
} from "lucide-react";
import {
  addDaysToDateString,
  formatDateDDMMYYYY,
  getMondayOfWeek,
} from "@/lib/shift-calculator";
import type { ActiveNowInfo, WeekScheduleItem } from "@/components/types";
import { WeekTableView } from "@/components/WeekTableView";

interface WeekOverviewProps {
  selectedDate: string;
  todayVN: string;
  savedStartDate?: string | null;
  activeNow?: ActiveNowInfo | null;
  isAdmin?: boolean;
  reloadKey?: number;
  onSelectDate: (date: string) => void;
  onOpenRotateModal?: () => void;
  onClearWeek?: (weekStartDate: string) => Promise<void> | void;
}

function formatVietnameseDayLabel(dateStr: string): {
  weekday: string;
  dayMonth: string;
} {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = new Intl.DateTimeFormat("vi-VN", {
    weekday: "short",
    timeZone: "UTC",
  }).format(dt);
  return {
    weekday,
    dayMonth: `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`,
  };
}

function badgeClass(status: string): string {
  switch (status) {
    case "standard":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "understaffed":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "overstaffed":
      return "bg-cyan-50 text-cyan-800 border-cyan-200";
    default:
      return "bg-slate-100 text-slate-500 border-slate-200";
  }
}

export function WeekOverview({
  selectedDate,
  todayVN,
  savedStartDate,
  activeNow,
  isAdmin,
  reloadKey = 0,
  onSelectDate,
  onOpenRotateModal,
  onClearWeek,
}: WeekOverviewProps) {
  const [startDate, setStartDate] = useState(
    getMondayOfWeek(savedStartDate || selectedDate)
  );
  const [displayMode, setDisplayMode] = useState<"table" | "cards">("table");
  const [items, setItems] = useState<WeekScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/schedules?startDate=${startDate}&days=7`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setItems(Array.isArray(data.items) ? data.items : []);
      })
      .catch(() => {
        if (!active) return;
        setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [startDate, reloadKey]);

  const endDate = addDaysToDateString(startDate, 6);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-600 text-white">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Lịch tuần ({formatDateDDMMYYYY(startDate)} –{" "}
              {formatDateDDMMYYYY(endDate)})
            </h2>
            <p className="text-xs text-slate-500">
              Xem gọn cả 7 ngày hoặc chọn ngày cụ thể để điều chỉnh chi tiết
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setDisplayMode("table")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                displayMode === "table"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Bảng cả tuần
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode("cards")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                displayMode === "cards"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Thẻ 7 ngày
            </button>
          </div>

          <a
            href={`/api/schedules/export-docx?startDate=${startDate}&days=7`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
          >
            <FileDown className="h-3.5 w-3.5" />
            Xuất .docx
          </a>
          {isAdmin && onOpenRotateModal && (
            <button
              type="button"
              onClick={onOpenRotateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Xoay vòng
            </button>
          )}
          {isAdmin && onClearWeek && (
            <button
              type="button"
              onClick={() => onClearWeek(startDate)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa tuần
            </button>
          )}
          <button
            type="button"
            onClick={() => setStartDate((d) => addDaysToDateString(d, -7))}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            title="Tuần trước"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setStartDate(getMondayOfWeek(todayVN))}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Tuần này
          </button>
          <button
            type="button"
            onClick={() => setStartDate((d) => addDaysToDateString(d, 7))}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            title="Tuần sau"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {displayMode === "table" ? (
        <WeekTableView
          startDate={startDate}
          items={items}
          loading={loading}
          todayVN={todayVN}
          selectedDate={selectedDate}
          activeNow={activeNow}
          isAdmin={isAdmin}
          showNavHeader={false}
          onSelectDate={onSelectDate}
          onOpenRotateModal={onOpenRotateModal}
        />
      ) : loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-3xl border border-slate-200 bg-white p-4"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const { weekday, dayMonth } = formatVietnameseDayLabel(item.date);
            const isToday = item.date === todayVN;
            const isSelected = item.date === selectedDate;

            return (
              <button
                key={item.date}
                type="button"
                onClick={() => onSelectDate(item.date)}
                className={`flex flex-col gap-3 rounded-3xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] ${
                  isSelected
                    ? "border-blue-500 bg-blue-50/40 ring-2 ring-blue-100"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {weekday}
                    </span>
                    <div className="tabular-nums text-lg font-bold text-slate-900">
                      {dayMonth}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isToday && (
                      <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        Hôm nay
                      </span>
                    )}
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                      {item.day.peopleCount + item.night.peopleCount} lượt
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div
                    className={`rounded-2xl border p-2.5 ${badgeClass(
                      item.day.status
                    )}`}
                  >
                    <div className="flex items-center gap-1 text-[11px] font-semibold">
                      <Sun className="h-3.5 w-3.5" />
                      Ca Sáng
                    </div>
                    <div className="mt-1 tabular-nums text-sm font-bold">
                      {item.day.peopleCount}/{item.day.standardPeopleCount} người
                    </div>
                    <div className="tabular-nums text-[11px] opacity-85">
                      {item.day.peopleCount > 0
                        ? item.day.averageDurationLabel
                        : "Chưa xếp"}
                    </div>
                  </div>

                  <div
                    className={`rounded-2xl border p-2.5 ${badgeClass(
                      item.night.status
                    )}`}
                  >
                    <div className="flex items-center gap-1 text-[11px] font-semibold">
                      <Moon className="h-3.5 w-3.5" />
                      Ca Đêm
                    </div>
                    <div className="mt-1 tabular-nums text-sm font-bold">
                      {item.night.peopleCount}/{item.night.standardPeopleCount}{" "}
                      người
                    </div>
                    <div className="tabular-nums text-[11px] opacity-85">
                      {item.night.peopleCount > 0
                        ? item.night.averageDurationLabel
                        : "Chưa xếp"}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
