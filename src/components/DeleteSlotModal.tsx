"use client";

import { useState } from "react";
import { X, Sun, Moon, Trash2, Layers } from "lucide-react";
import {
  calculateShiftDurationPlan,
  formatClockVietnamese,
  type ComputedSlot,
} from "@/lib/shift-calculator";

export interface DeleteSlotTarget {
  daySlot?: ComputedSlot | null;
  nightSlot?: ComputedSlot | null;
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

function formatRemainingPreview(remaining: number): string {
  if (remaining <= 0) return "Ca sẽ trống (0 người)";
  const plan = calculateShiftDurationPlan(remaining);
  if (plan.earlyCount === 0) {
    return `Còn ${remaining} người → tất cả ${remaining} ca đều tròn ${plan.normalDurationLabel}`;
  }
  return `Còn ${remaining} người → ${plan.earlyCount} ca đầu ${plan.earlyDurationLabel}, ${remaining - plan.earlyCount} ca sau ${plan.normalDurationLabel}`;
}

export function DeleteSlotModal({
  target,
  onClose,
  onDeleteDayOnly,
  onDeleteNightOnly,
  onDeleteBoth,
}: DeleteSlotModalProps) {
  const [busy, setBusy] = useState<"day" | "night" | "both" | null>(null);

  const { daySlot, nightSlot, dayPeopleCount, nightPeopleCount } = target;
  const hasBoth = Boolean(daySlot && nightSlot);
  const samePerson = Boolean(
    daySlot && nightSlot && daySlot.personName === nightSlot.personName
  );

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
                  <span className="text-sm font-bold text-amber-950">
                    {busy === "day" ? "Đang xóa Ca Sáng..." : "Chỉ xóa Ca Sáng"}
                  </span>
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
                  {formatRemainingPreview(dayPeopleCount - 1)}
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
                  <span className="text-sm font-bold text-indigo-950">
                    {busy === "night"
                      ? "Đang xóa Ca Đêm..."
                      : "Chỉ xóa Ca Đêm"}
                  </span>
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
                  {formatRemainingPreview(nightPeopleCount - 1)}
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
                  Ca Sáng: {formatRemainingPreview(dayPeopleCount - 1)}
                  <br />
                  Ca Đêm: {formatRemainingPreview(nightPeopleCount - 1)}
                </p>
              </div>
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={onClose}
          className="mt-4 w-full rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
        >
          Hủy
        </button>
      </div>
    </div>
  );
}
