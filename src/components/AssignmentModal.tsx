"use client";

import { useMemo, useState } from "react";
import { X, UserPlus, Pencil, Clock, Users, RotateCcw } from "lucide-react";
import {
  calculateShiftDurationPlan,
  computeDurationsAfterAddition,
  computeManualTimeEdit,
  computeShiftSlots,
  formatClock,
  formatClockVietnamese,
  formatDuration,
  parseCustomTimeRange,
  parseShiftClockToAbsoluteMinute,
  type ComputedSlot,
  type ManualTimeAdjustMode,
  type RawAssignment,
  type ShiftType,
} from "@/lib/shift-calculator";
import type { StaffMember } from "@/components/types";

export type ManualTimeDraftAction =
  | {
      resetToAuto: true;
    }
  | {
      resetToAuto?: false;
      startTime: string;
      endTime: string;
      adjustMode: ManualTimeAdjustMode;
    };

export interface AssignmentDraftPayload {
  personName: string;
  phone: string;
  role: "Trực ca" | "Vắng mặt";
  note: string;
  staffId?: string;
  avatar?: string;
  saveToStaff?: boolean;
  manualTime?: ManualTimeDraftAction;
}

interface AssignmentModalProps {
  mode: "add" | "edit";
  date: string;
  shiftType: ShiftType;
  currentPeopleCount: number;
  currentSlots?: ComputedSlot[];
  currentRawAssignments?: RawAssignment[];
  staffList: StaffMember[];
  editingSlot?: ComputedSlot | null;
  onClose: () => void;
  onSubmitDraft: (payload: AssignmentDraftPayload) => void;
}

export function AssignmentModal({
  mode,
  date,
  shiftType,
  currentPeopleCount,
  currentSlots = [],
  currentRawAssignments,
  staffList,
  editingSlot,
  onClose,
  onSubmitDraft,
}: AssignmentModalProps) {
  const [personName, setPersonName] = useState(editingSlot?.personName || "");
  const [phone, setPhone] = useState(editingSlot?.phone || "");
  const [role, setRole] = useState<"Trực ca" | "Vắng mặt">(
    editingSlot?.role === "Vắng mặt" ? "Vắng mặt" : "Trực ca"
  );
  const [note, setNote] = useState(editingSlot?.note || "");
  const [selectedStaffId, setSelectedStaffId] = useState<string>(
    editingSlot?.staffId || ""
  );
  const [selectedAvatar, setSelectedAvatar] = useState<string>(
    editingSlot?.avatar || ""
  );
  const [saveToStaff, setSaveToStaff] = useState(true);
  const [startTime, setStartTime] = useState(editingSlot?.startTime || "");
  const [endTime, setEndTime] = useState(editingSlot?.endTime || "");
  const [adjustMode, setAdjustMode] = useState<ManualTimeAdjustMode>("single");
  const [resetManualToAuto, setResetManualToAuto] = useState(false);
  const [error, setError] = useState("");

  const baseRawAssignments = useMemo<RawAssignment[]>(() => {
    if (currentRawAssignments && currentRawAssignments.length > 0) {
      return currentRawAssignments;
    }
    return currentSlots.map((slot, idx) => ({
      _id: slot._id,
      staffId: slot.staffId,
      personName: slot.personName,
      phone: slot.phone || "",
      role: slot.role || "Trực ca",
      note: slot.note || "",
      avatar: slot.avatar || "",
      order: idx,
      ...(slot.isManualTime && slot.customStartTime && slot.customEndTime
        ? {
            customStartTime: slot.customStartTime,
            customEndTime: slot.customEndTime,
          }
        : {}),
    }));
  }, [currentRawAssignments, currentSlots]);

  const autoSlotAfterReset = useMemo<ComputedSlot | null>(() => {
    if (mode !== "edit" || !editingSlot) return null;
    const stripped = baseRawAssignments.map((item) => {
      if (item._id !== editingSlot._id) return item;
      const copy = { ...item };
      delete copy.customStartTime;
      delete copy.customEndTime;
      return copy;
    });
    const computed = computeShiftSlots(date, shiftType, stripped);
    return computed.slots.find((s) => s._id === editingSlot._id) || null;
  }, [mode, editingSlot, baseRawAssignments, date, shiftType]);

  const timeChanged =
    mode === "edit" &&
    Boolean(editingSlot) &&
    !resetManualToAuto &&
    (startTime !== editingSlot!.startTime || endTime !== editingSlot!.endTime);

  const parsedCurrentRange = useMemo(
    () =>
      mode === "edit" ? parseCustomTimeRange(shiftType, startTime, endTime) : null,
    [mode, shiftType, startTime, endTime]
  );

  const manualTimePreview = useMemo(() => {
    if (mode !== "edit" || !editingSlot) return null;
    return computeManualTimeEdit(
      date,
      shiftType,
      baseRawAssignments,
      editingSlot._id,
      startTime,
      endTime,
      adjustMode
    );
  }, [mode, editingSlot, date, shiftType, baseRawAssignments, startTime, endTime, adjustMode]);

  const effectiveAdjustMode: ManualTimeAdjustMode =
    adjustMode === "neighbors" && manualTimePreview?.canAdjustNeighbors
      ? "neighbors"
      : adjustMode === "redistribute_after" &&
          manualTimePreview?.canRedistributeAfter
        ? "redistribute_after"
        : "single";

  const handleQuickAdjustEnd = (deltaMinutes: number) => {
    const startAbs = parseShiftClockToAbsoluteMinute(shiftType, startTime);
    const endAbs = parseShiftClockToAbsoluteMinute(shiftType, endTime);
    if (startAbs === null || endAbs === null) return;
    const maxAbs = shiftType === "night" ? 2159 : 1439;
    const nextEnd = Math.min(
      maxAbs,
      Math.max(startAbs + 15, endAbs + deltaMinutes)
    );
    setEndTime(formatClock(nextEnd).time);
    setResetManualToAuto(false);
    setError("");
  };

  const handleSetDurationPreset = (durationMinutes: number) => {
    const startAbs = parseShiftClockToAbsoluteMinute(shiftType, startTime);
    if (startAbs === null) return;
    const maxAbs = shiftType === "night" ? 2159 : 1439;
    const nextEnd = Math.min(maxAbs, startAbs + durationMinutes);
    if (nextEnd <= startAbs) return;
    setEndTime(formatClock(nextEnd).time);
    setResetManualToAuto(false);
    setError("");
  };

  const handleResetTimeInputs = () => {
    if (!editingSlot) return;
    if (editingSlot.isManualTime && autoSlotAfterReset) {
      setStartTime(autoSlotAfterReset.startTime);
      setEndTime(autoSlotAfterReset.endTime);
      setResetManualToAuto(true);
      setAdjustMode("single");
    } else {
      setStartTime(editingSlot.startTime);
      setEndTime(editingSlot.endTime);
      setResetManualToAuto(false);
      setAdjustMode("single");
    }
    setError("");
  };

  const nextCount = mode === "add" ? currentPeopleCount + 1 : currentPeopleCount;
  const currentPlan = calculateShiftDurationPlan(currentPeopleCount);
  const nextPlan = calculateShiftDurationPlan(nextCount);
  const additionPlan =
    mode === "add" && currentSlots.length > 0
      ? computeDurationsAfterAddition(date, shiftType, currentSlots, 1)
      : null;
  const formatPlanLabel = (plan: ReturnType<typeof calculateShiftDurationPlan>) =>
    plan.earlyCount > 0
      ? `ca đầu ${plan.earlyDurationLabel} / ca sau ${plan.normalDurationLabel}`
      : `${plan.normalDurationLabel}/người`;

  const handleSelectStaff = (member: StaffMember) => {
    setSelectedStaffId(member._id);
    setSelectedAvatar(member.avatar || "");
    setPersonName(member.name);
    setPhone(member.phone || "");
    setRole(
      member.isAbsent || member.role === "Vắng mặt" ? "Vắng mặt" : "Trực ca"
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedName = personName.trim();
    if (!trimmedName) {
      setError("Vui lòng nhập tên người trực.");
      return;
    }

    let manualTime: ManualTimeDraftAction | undefined;
    if (mode === "edit" && editingSlot) {
      if (resetManualToAuto) {
        manualTime = { resetToAuto: true };
      } else if (timeChanged) {
        if (!manualTimePreview?.valid) {
          setError(
            manualTimePreview?.error ||
              "Khung giờ trực không hợp lệ (giờ kết thúc phải sau giờ bắt đầu)."
          );
          return;
        }
        manualTime = {
          startTime,
          endTime,
          adjustMode: effectiveAdjustMode,
        };
      }
    }

    onSubmitDraft({
      personName: trimmedName,
      phone: phone.trim(),
      role,
      note: note.trim(),
      staffId: selectedStaffId || undefined,
      avatar: selectedAvatar || undefined,
      saveToStaff: mode === "add" && !selectedStaffId && saveToStaff,
      manualTime,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-4 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-2xl text-white ${
                shiftType === "day" ? "bg-amber-500" : "bg-indigo-600"
              }`}
            >
              {mode === "add" ? (
                <UserPlus className="h-5 w-5" />
              ) : (
                <Pencil className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {mode === "add"
                  ? `Thêm người trực • ${shiftType === "day" ? "Ca Sáng" : "Ca Đêm"}`
                  : `Chỉnh sửa • ${shiftType === "day" ? "Ca Sáng" : "Ca Đêm"}`}
              </h3>
              <p className="text-xs text-slate-500">
                {shiftType === "day"
                  ? "Khung ca 06:00 – 18:00 (12 tiếng)"
                  : "Khung ca 18:00 – 06:00 hôm sau (12 tiếng)"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Xem trước tự động tính lại thời gian trực khi thêm người */}
        {mode === "add" && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-800">
            <Clock className="h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <span className="font-semibold">Tự động cập nhật thời lượng:</span>{" "}
              {currentPeopleCount === 0 ? (
                <>
                  Ca sẽ có <strong>1 người</strong> ({formatPlanLabel(nextPlan)}).
                </>
              ) : additionPlan?.mode === "upcoming_only" ? (
                <span>{additionPlan.summaryPreview}.</span>
              ) : (
                <>
                  Từ <strong>{currentPeopleCount} người</strong> (
                  {formatPlanLabel(currentPlan)}) →{" "}
                  <strong>{nextCount} người</strong> (
                  <strong className="text-emerald-700">
                    {formatPlanLabel(nextPlan)}
                  </strong>
                  ).
                </>
              )}
            </div>
          </div>
        )}

        {/* Chọn nhanh từ danh bạ nhân sự */}
        {mode === "add" && staffList.length > 0 && (
          <div className="mb-4">
            <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Users className="h-3.5 w-3.5" />
              Chọn nhanh từ danh sách nhân sự
            </label>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-2.5">
              {staffList.map((member) => {
                const active = selectedStaffId === member._id;
                const absent = member.isAbsent || member.role === "Vắng mặt";
                return (
                  <button
                    key={member._id}
                    type="button"
                    onClick={() => handleSelectStaff(member)}
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? "bg-blue-600 text-white shadow-xs"
                        : absent
                          ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                          : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                  >
                    {member.name}
                    {absent ? " (Vắng)" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Họ và tên người trực <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={personName}
              onChange={(e) => {
                setPersonName(e.target.value);
                if (selectedStaffId) {
                  setSelectedStaffId("");
                  setSelectedAvatar("");
                }
              }}
              required
              placeholder="Ví dụ: Nguyễn Văn An"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {/* Sửa giờ trực bằng tay (chỉ hiển thị ở chức năng chỉnh sửa) */}
          {mode === "edit" && editingSlot && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Clock className="h-3.5 w-3.5 text-blue-600" />
                  <span>Sửa giờ trực bằng tay</span>
                  {(timeChanged || (editingSlot.isManualTime && !resetManualToAuto)) ? (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                      Thủ công
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      Tự động
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {parsedCurrentRange ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 tabular-nums text-[11px] font-bold text-emerald-800">
                      {formatDuration(parsedCurrentRange.durationMinutes)}
                    </span>
                  ) : (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                      Giờ không hợp lệ
                    </span>
                  )}

                  {(timeChanged || (editingSlot.isManualTime && !resetManualToAuto)) && (
                    <button
                      type="button"
                      onClick={handleResetTimeInputs}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                      title={
                        editingSlot.isManualTime
                          ? "Bỏ giờ thủ công và quay lại giờ tự động"
                          : "Khôi phục lại giờ ban đầu"
                      }
                    >
                      <RotateCcw className="h-3 w-3" />
                      {editingSlot.isManualTime ? "Về tự động" : "Đặt lại"}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>Giờ bắt đầu</span>
                    {shiftType === "night" && parsedCurrentRange?.startIsNextDay && (
                      <span className="rounded bg-indigo-100 px-1 text-[10px] font-bold text-indigo-700">
                        +1 hôm sau
                      </span>
                    )}
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => {
                      setStartTime(e.target.value);
                      setResetManualToAuto(false);
                      setError("");
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 tabular-nums text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>Giờ kết thúc</span>
                    {shiftType === "night" && parsedCurrentRange?.endIsNextDay && (
                      <span className="rounded bg-indigo-100 px-1 text-[10px] font-bold text-indigo-700">
                        +1 hôm sau
                      </span>
                    )}
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      setResetManualToAuto(false);
                      setError("");
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 tabular-nums text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              {/* Nút tăng/giảm nhanh thời lượng */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500">
                  Nhanh:
                </span>
                {([-30, -15, 15, 30] as const).map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => handleQuickAdjustEnd(delta)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 tabular-nums text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  >
                    {delta > 0 ? `+${delta}p` : `${delta}p`}
                  </button>
                ))}
                <span className="mx-0.5 text-slate-300">|</span>
                {([
                  { label: "1h", minutes: 60 },
                  { label: "1h30", minutes: 90 },
                  { label: "2h", minutes: 120 },
                ] as const).map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    onClick={() => handleSetDurationPreset(preset.minutes)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 tabular-nums text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {!parsedCurrentRange && (
                <p className="text-xs font-medium text-red-600">
                  Giờ kết thúc phải sau giờ bắt đầu
                  {shiftType === "night"
                    ? " (Ca Đêm tính từ 12:00 hôm nay qua 11:59 hôm sau)."
                    : "."}
                </p>
              )}

              {resetManualToAuto && autoSlotAfterReset && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
                  Sẽ bỏ giờ thủ công và trở về khung giờ tự động:{" "}
                  <strong className="tabular-nums">
                    {formatClockVietnamese(autoSlotAfterReset.startTime)} –{" "}
                    {formatClockVietnamese(autoSlotAfterReset.endTime)}
                  </strong>{" "}
                  ({autoSlotAfterReset.durationLabel}).
                </div>
              )}

              {/* Chọn cách áp dụng khi đã thay đổi giờ */}
              {timeChanged && parsedCurrentRange && manualTimePreview && (
                <div className="space-y-2 border-t border-slate-200/80 pt-2.5">
                  <p className="text-[11px] font-semibold text-slate-600">
                    Cách áp dụng giờ mới:
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => setAdjustMode("single")}
                      className={`rounded-xl border px-2.5 py-2 text-left transition ${
                        effectiveAdjustMode === "single"
                          ? "border-blue-500 bg-blue-50 text-blue-900 ring-1 ring-blue-200"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-[11px] font-bold">Chỉ sửa ca này</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        Giữ nguyên giờ người khác
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={!manualTimePreview.canAdjustNeighbors}
                      onClick={() => setAdjustMode("neighbors")}
                      className={`rounded-xl border px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        effectiveAdjustMode === "neighbors"
                          ? "border-blue-500 bg-blue-50 text-blue-900 ring-1 ring-blue-200"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-[11px] font-bold">Nối ca liền kề</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        Tự nối ca trước/sau
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={!manualTimePreview.canRedistributeAfter}
                      onClick={() => setAdjustMode("redistribute_after")}
                      className={`rounded-xl border px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        effectiveAdjustMode === "redistribute_after"
                          ? "border-blue-500 bg-blue-50 text-blue-900 ring-1 ring-blue-200"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-[11px] font-bold">Chia lại ca sau</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        Chia đều giờ còn lại
                      </div>
                    </button>
                  </div>

                  {manualTimePreview.affectedSlots.length > 0 && (
                    <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-900">
                      <div className="mb-1 font-bold">
                        Xem trước các ca sẽ tự điều chỉnh ({manualTimePreview.affectedSlots.length}):
                      </div>
                      <ul className="max-h-24 space-y-0.5 overflow-y-auto tabular-nums">
                        {manualTimePreview.affectedSlots.map((aff) => (
                          <li key={aff.index} className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">
                              #{aff.index + 1} {aff.personName}
                            </span>
                            <span className="shrink-0">
                              <span className="text-slate-400 line-through">
                                {formatClockVietnamese(aff.oldStartTime)}–
                                {formatClockVietnamese(aff.oldEndTime)}
                              </span>{" "}
                              →{" "}
                              <strong>
                                {formatClockVietnamese(aff.newStartTime)}–
                                {formatClockVietnamese(aff.newEndTime)}
                              </strong>{" "}
                              ({formatDuration(aff.newDurationMinutes)})
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Trạng thái
              </label>
              <select
                value={role}
                onChange={(e) =>
                  setRole(e.target.value as "Trực ca" | "Vắng mặt")
                }
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
              >
                <option value="Trực ca">Trực ca</option>
                <option value="Vắng mặt">Vắng mặt</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Số điện thoại
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xx xxx xxx"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Ghi chú ca trực
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Bàn giao thiết bị, trực thay..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {mode === "add" && !selectedStaffId && (
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={saveToStaff}
                onChange={(e) => setSaveToStaff(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Lưu người này vào danh bạ nhân sự để chọn nhanh cho lần sau
            </label>
          )}

          <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            Thay đổi sẽ được áp dụng tạm trên màn hình để dễ Hoàn tác / Khôi phục. Nhấn{" "}
            <strong className="text-slate-700">Lưu thay đổi</strong> ở thanh trên để lưu chính thức.
          </p>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="flex-1 rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99]"
            >
              {mode === "add" ? "Thêm & tính lại giờ" : "Áp dụng thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
