"use client";

import { useState } from "react";
import { X, Sun, Moon, Trash2, Layers } from "lucide-react";
import {
  computeDurationsAfterDeletion,
  formatClockVietnamese,
  type ComputedSlot,
  type SlotTimeStatus,
} from "@/lib/shift-calculator";

export interface DeleteSlotTarget {
  date: string;
  daySlot?: ComputedSlot | null;
  nightSlot?: ComputedSlot | null;
  daySlots: ComputedSlot[];
  nightSlots: ComputedSlot[];
  dayPeopleCount: number;
  nightPeopleCount: number;
}

interface DeleteSlotModalProps {
  target: DeleteSlotTarget;
  onClose: () => void;
  onDeleteDayOnly: (slot: ComputedSlot) => Promise<void>;
  onDeleteNightOnly: (slot: ComputedSlot) => Promise<void>;
  onDeleteBoth: (daySlot: ComputedSlot, nightSlot: ComputedSlot) => Promise<void>;
}

function renderSlotStatusBadge(status: SlotTimeStatus) {
  if (status === "active") {
    return (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
        Đang trực
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
        Đã trực xong
      </span>
    );
  }
  return null;
}

export function DeleteSlotModal({
  target,
  onClose,
  onDeleteDayOnly,
  onDeleteNightOnly,
  onDeleteBoth,
}: DeleteSlotModalProps) {
  const [busy, setBusy] = useState<"day" | "night" | "both" | null>(null);

  const { date, daySlot, nightSlot, daySlots, nightSlots } = target;
  const hasBoth = Boolean(daySlot && nightSlot);
  const samePerson = Boolean(
    daySlot && nightSlot && daySlot.personName === nightSlot.personName
  );

  const now = new Date();
  const dayRecalc = daySlot
    ? computeDurationsAfterDeletion(
        date,
        "day",
        daySlots,
        Math.max(
          0,
          daySlots.findIndex((s) => s._id === daySlot._id)
        ),
        now
      )
    : null;
  const nightRecalc = nightSlot
    ? computeDurationsAfterDeletion(
        date,
        "night",
        nightSlots,
        Math.max(
          0,
          nightSlots.findIndex((s) => s._id === nightSlot._id)
        ),
        now
      )
    : null;

  const titleName = samePerson
    ? daySlot!.personName
    : daySlot && nightSlot
      ? `${daySlot.personName} / ${nightSlot.personName}`
      : daySlot?.personName || nightSlot?.personName || "";

  const runDelete = async (
    kind: "day" | "night" | "both",
    fn: () => Promise<void>
  ) => {
    setBusy(kind);
    try {
      await fn();
      onClose();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-4 backdrop-blur-xs sm:items-center"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Xóa phân công trực
              </h3>
              <p className="text-xs text-slate-500">
                Chọn ca cần xóa cho{" "}
                <strong className="text-slate-800">{titleName}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {daySlot && (
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => runDelete("day", () => onDeleteDayOnly(daySlot))}
              className="flex w-full items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-left transition hover:bg-amber-100/70 active:scale-[0.99] disabled:opacity-60"
            >
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                <Sun className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-amber-950">
                      {busy === "day" ? "Đang xóa Ca Sáng..." : "Chỉ xóa Ca Sáng"}
                    </span>
                    {dayRecalc && renderSlotStatusBadge(dayRecalc.deletedSlotStatus)}
                  </div>
                  <span className="tabular-nums rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    {formatClockVietnamese(daySlot.startTime)} –{" "}
                    {formatClockVietnamese(daySlot.endTime)}
                  </span>
                </div>
                {!samePerson && (
                  <p className="mt-0.5 text-xs font-semibold text-amber-900">
                    {daySlot.personName}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-amber-800/90">
                  {dayRecalc?.summaryPreview}
                </p>
              </div>
            </button>
          )}

          {nightSlot && (
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() =>
                runDelete("night", () => onDeleteNightOnly(nightSlot))
              }
              className="flex w-full items-start gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-left transition hover:bg-indigo-100/70 active:scale-[0.99] disabled:opacity-60"
            >
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Moon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-indigo-950">
                      {busy === "night"
                        ? "Đang xóa Ca Đêm..."
                        : "Chỉ xóa Ca Đêm"}
                    </span>
                    {nightRecalc &&
                      renderSlotStatusBadge(nightRecalc.deletedSlotStatus)}
                  </div>
                  <span className="tabular-nums rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                    {formatClockVietnamese(nightSlot.startTime)} –{" "}
                    {formatClockVietnamese(nightSlot.endTime)}
                  </span>
                </div>
                {!samePerson && (
                  <p className="mt-0.5 text-xs font-semibold text-indigo-900">
                    {nightSlot.personName}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-indigo-800/90">
                  {nightRecalc?.summaryPreview}
                </p>
              </div>
            </button>
          )}

          {hasBoth && daySlot && nightSlot && (
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() =>
                runDelete("both", () => onDeleteBoth(daySlot, nightSlot))
              }
              className="flex w-full items-start gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-3.5 text-left transition hover:bg-red-100/80 active:scale-[0.99] disabled:opacity-60"
            >
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
                <Layers className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-red-950">
                    {busy === "both"
                      ? "Đang xóa cả 2 buổi..."
                      : "Xóa cả 2 buổi (Sáng & Đêm)"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-red-800/90">
                  Ca Sáng: {dayRecalc?.summaryPreview}
                  <br />
                  Ca Đêm: {nightRecalc?.summaryPreview}
                </p>
              </div>
            </button>
          )}
        </div>

        <p className="mt-3 rounded-2xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          Thao tác xóa chỉ tạm áp dụng trên màn hình (không tự lưu). Bạn có thể bấm{" "}
          <strong className="text-slate-700">Hoàn tác</strong> /{" "}
          <strong className="text-slate-700">Khôi phục</strong> nếu xóa nhầm, hoặc bấm{" "}
          <strong className="text-slate-700">Lưu thay đổi</strong> để xác nhận.
        </p>

        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={onClose}
          className="mt-3 w-full rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
        >
          Hủy
        </button>
      </div>
    </div>
  );
}
