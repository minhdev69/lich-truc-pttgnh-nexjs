"use client";

import { useState } from "react";
import { X, UserPlus, Pencil, Clock, Users } from "lucide-react";
import {
  calculateShiftDurationPlan,
  type ComputedSlot,
  type ShiftType,
} from "@/lib/shift-calculator";
import type { StaffMember } from "@/components/types";

interface AssignmentModalProps {
  mode: "add" | "edit";
  date: string;
  shiftType: ShiftType;
  currentPeopleCount: number;
  staffList: StaffMember[];
  editingSlot?: ComputedSlot | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

export function AssignmentModal({
  mode,
  date,
  shiftType,
  currentPeopleCount,
  staffList,
  editingSlot,
  onClose,
  onSaved,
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
  const [saveToStaff, setSaveToStaff] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const nextCount = mode === "add" ? currentPeopleCount + 1 : currentPeopleCount;
  const currentPlan = calculateShiftDurationPlan(currentPeopleCount);
  const nextPlan = calculateShiftDurationPlan(nextCount);
  const formatPlanLabel = (plan: ReturnType<typeof calculateShiftDurationPlan>) =>
    plan.earlyCount > 0
      ? `ca đầu ${plan.earlyDurationLabel} / ca sau ${plan.normalDurationLabel}`
      : `${plan.normalDurationLabel}/người`;

  const handleSelectStaff = (member: StaffMember) => {
    setSelectedStaffId(member._id);
    setPersonName(member.name);
    setPhone(member.phone || "");
    setRole(
      member.isAbsent || member.role === "Vắng mặt" ? "Vắng mặt" : "Trực ca"
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedName = personName.trim();
    if (!trimmedName) {
      setError("Vui lòng nhập tên người trực.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "add") {
        const res = await fetch("/api/schedules/assignments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date,
            shiftType,
            personName: trimmedName,
            phone: phone.trim(),
            role: role.trim(),
            note: note.trim(),
            staffId: selectedStaffId || undefined,
            saveToStaff: !selectedStaffId && saveToStaff,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Không thể thêm người trực.");
          return;
        }
        const newAvg =
          data.shift?.averageDurationLabel || formatPlanLabel(nextPlan);
        await onSaved(
          `Đã thêm ${trimmedName}. Thời gian trực cập nhật: ${newAvg} (${nextCount} người).`
        );
        onClose();
      } else if (editingSlot) {
        const res = await fetch(
          `/api/schedules/assignments/${editingSlot._id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              personName: trimmedName,
              phone: phone.trim(),
              role: role.trim(),
              note: note.trim(),
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Không thể cập nhật phân công.");
          return;
        }
        await onSaved(`Đã cập nhật thông tin trực cho ${trimmedName}.`);
        onClose();
      }
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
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
                  : "Chỉnh sửa người phân công trực"}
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
                if (selectedStaffId) setSelectedStaffId("");
              }}
              required
              placeholder="Ví dụ: Nguyễn Văn An"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>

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

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60"
            >
              {loading
                ? "Đang lưu..."
                : mode === "add"
                  ? "Thêm & tính lại giờ"
                  : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
