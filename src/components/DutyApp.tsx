"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  KeyRound,
  LogIn,
  LogOut,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  CheckCircle2,
  AlertCircle,
  Table2,
  LayoutGrid,
  FileDown,
  RotateCw,
  RotateCcw,
  Save,
  Undo2,
  Trash2,
} from "lucide-react";
import {
  addDaysToDateString,
  computeDurationsAfterAddition,
  computeDurationsAfterDeletion,
  computeManualTimeEdit,
  computeShiftSlots,
  formatClockVietnamese,
  formatDateDDMMYYYY,
  getMondayOfWeek,
  getVietnamDateString,
  isSlotCurrentlyActive,
  type ComputedShiftSummary,
  type ComputedSlot,
  type RawAssignment,
  type ShiftType,
} from "@/lib/shift-calculator";
import type {
  AdminUser,
  DayScheduleResponse,
  StaffMember,
  WeekScheduleItem,
} from "@/components/types";
import { ShiftCard } from "@/components/ShiftCard";
import { ScheduleTableView } from "@/components/ScheduleTableView";
import { WeekTableView } from "@/components/WeekTableView";
import {
  DeleteSlotModal,
  type DeleteSlotTarget,
} from "@/components/DeleteSlotModal";
import {
  PersonContactModal,
  type PersonContactTarget,
} from "@/components/PersonContactModal";
import { RotateWeekModal } from "@/components/RotateWeekModal";
import { AuthModal } from "@/components/AuthModal";
import {
  AssignmentModal,
  type AssignmentDraftPayload,
} from "@/components/AssignmentModal";
import { WeekOverview } from "@/components/WeekOverview";
import { StaffPanel } from "@/components/StaffPanel";
import { PwaInstaller } from "@/components/PwaInstaller";

type TabKey = "schedule" | "week" | "staff";
type ScheduleViewMode = "table" | "week-table" | "cards";

interface ToastState {
  message: string;
  type: "success" | "error";
}

interface PendingNewStaffItem {
  personName: string;
  phone?: string;
  role?: string;
}

interface DayDraftSnapshot {
  day: RawAssignment[];
  night: RawAssignment[];
  pendingNewStaff: PendingNewStaffItem[];
}

interface DayDraftState {
  date: string;
  current: DayDraftSnapshot;
  history: DayDraftSnapshot[];
}

function makeClientSlotId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `draft_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function toRawAssignmentsFromShift(shift: ComputedShiftSummary): RawAssignment[] {
  return shift.slots.map((slot, idx) => ({
    _id: slot._id,
    staffId: slot.staffId,
    personName: slot.personName,
    phone: slot.phone || "",
    role: slot.role || "Trực ca",
    note: slot.note || "",
    avatar: slot.avatar || "",
    order: idx,
    ...(shift.hasCustomDurations
      ? { durationMinutes: slot.durationMinutes }
      : {}),
    ...(slot.isManualTime && slot.customStartTime && slot.customEndTime
      ? {
          customStartTime: slot.customStartTime,
          customEndTime: slot.customEndTime,
        }
      : {}),
  }));
}

function applyDurationsToAssignments(
  items: RawAssignment[],
  durations: number[] | null,
  clearCustomTimes = true
): RawAssignment[] {
  return items.map((item, idx) => {
    const next: RawAssignment = {
      ...item,
      order: idx,
    };
    const dur = durations?.[idx];
    if (typeof dur === "number" && dur > 0) {
      next.durationMinutes = dur;
    } else {
      delete next.durationMinutes;
    }
    if (clearCustomTimes) {
      delete next.customStartTime;
      delete next.customEndTime;
    }
    return next;
  });
}

function moveAssignmentInList(
  list: RawAssignment[],
  slotId: string,
  direction: "up" | "down"
): RawAssignment[] {
  const index = list.findIndex((s) => s._id === slotId);
  if (index === -1) return list;
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return list;

  const hasCustomDurations = list.some(
    (s) => typeof s.durationMinutes === "number" && s.durationMinutes > 0
  );
  const prevDurationsByPosition = hasCustomDurations
    ? list.map((s) => s.durationMinutes)
    : null;
  const hasCustomTimes = list.some(
    (s) => Boolean(s.customStartTime && s.customEndTime)
  );
  const prevCustomTimesByPosition = hasCustomTimes
    ? list.map((s) =>
        s.customStartTime && s.customEndTime
          ? { start: s.customStartTime, end: s.customEndTime }
          : null
      )
    : null;

  const next = list.map((s) => ({ ...s }));
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);

  return next.map((item, idx) => {
    const updated: RawAssignment = { ...item, order: idx };
    if (prevDurationsByPosition) {
      const dur = prevDurationsByPosition[idx];
      if (typeof dur === "number" && dur > 0) {
        updated.durationMinutes = dur;
      } else {
        delete updated.durationMinutes;
      }
    }
    if (prevCustomTimesByPosition) {
      const custom = prevCustomTimesByPosition[idx];
      if (custom) {
        updated.customStartTime = custom.start;
        updated.customEndTime = custom.end;
      } else {
        delete updated.customStartTime;
        delete updated.customEndTime;
      }
    }
    return updated;
  });
}

function deleteSlotFromDraftList(
  date: string,
  shiftType: ShiftType,
  list: RawAssignment[],
  slotId: string,
  now: Date
): {
  nextList: RawAssignment[];
  recalc: ReturnType<typeof computeDurationsAfterDeletion> | null;
} {
  const deleteIndex = list.findIndex((s) => s._id === slotId);
  if (deleteIndex === -1) {
    return { nextList: list, recalc: null };
  }
  const computed = computeShiftSlots(date, shiftType, list);
  const recalc = computeDurationsAfterDeletion(
    date,
    shiftType,
    computed.slots,
    deleteIndex,
    now
  );
  const remaining = list.filter((_, idx) => idx !== deleteIndex);
  return {
    nextList: applyDurationsToAssignments(remaining, recalc.durations),
    recalc,
  };
}

function formatVietnameseFullDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function DutyApp({
  initialDate,
  initialAdmin,
}: {
  initialDate: string;
  initialAdmin: AdminUser | null;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>("schedule");
  const [viewMode, setViewMode] = useState<ScheduleViewMode>("table");
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [todayVN, setTodayVN] = useState<string>(initialDate);
  const [schedule, setSchedule] = useState<DayScheduleResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [weekReloadKey, setWeekReloadKey] = useState<number>(0);
  const [inlineWeekItems, setInlineWeekItems] = useState<WeekScheduleItem[]>(
    []
  );
  const [inlineWeekLoading, setInlineWeekLoading] = useState<boolean>(false);

  const [admin, setAdmin] = useState<AdminUser | null>(initialAdmin);
  const isAdmin = Boolean(admin);

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [mobileShiftFilter, setMobileShiftFilter] = useState<
    "all" | "day" | "night"
  >("all");

  const [authModalMode, setAuthModalMode] = useState<
    "login" | "password" | null
  >(null);
  const [showRotateModal, setShowRotateModal] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteSlotTarget | null>(
    null
  );
  const [contactTarget, setContactTarget] =
    useState<PersonContactTarget | null>(null);
  const [assignmentModal, setAssignmentModal] = useState<{
    mode: "add" | "edit";
    shiftType: ShiftType;
    editingSlot?: ComputedSlot | null;
  } | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const [draftState, setDraftState] = useState<DayDraftState | null>(null);
  const [savingDraft, setSavingDraft] = useState<boolean>(false);

  const isDirty = Boolean(draftState && draftState.date === selectedDate);
  const unsavedSteps = isDirty ? draftState!.history.length : 0;

  const displayedSchedule = useMemo<DayScheduleResponse | null>(() => {
    if (!schedule) return null;
    if (!draftState || draftState.date !== schedule.date) return schedule;

    const draftDay = computeShiftSlots(
      schedule.date,
      "day",
      draftState.current.day,
      {
        updatedAt: schedule.day.updatedAt,
        updatedBy: schedule.day.updatedBy,
      }
    );
    const draftNight = computeShiftSlots(
      schedule.date,
      "night",
      draftState.current.night,
      {
        updatedAt: schedule.night.updatedAt,
        updatedBy: schedule.night.updatedBy,
      }
    );

    return {
      ...schedule,
      day: draftDay,
      night: draftNight,
    };
  }, [schedule, draftState]);

  const activeDaySlotId = useMemo(() => {
    if (!displayedSchedule) return null;
    const found = displayedSchedule.day.slots.find((slot) =>
      isSlotCurrentlyActive(displayedSchedule.date, slot)
    );
    return found?._id ?? null;
  }, [displayedSchedule]);

  const activeNightSlotId = useMemo(() => {
    if (!displayedSchedule) return null;
    const found = displayedSchedule.night.slots.find((slot) =>
      isSlotCurrentlyActive(displayedSchedule.date, slot)
    );
    return found?._id ?? null;
  }, [displayedSchedule]);

  const notify = useCallback(
    (message: string, type: "success" | "error" = "success") => {
      setToast({ message, type });
    },
    []
  );

  // Cảnh báo nếu đóng/tải lại trang khi còn thay đổi chưa lưu
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const requestChangeDate = useCallback(
    (nextDate: string) => {
      if (nextDate === selectedDate) return;
      if (isDirty) {
        const ok = window.confirm(
          `Ngày ${formatDateDDMMYYYY(
            selectedDate
          )} đang có ${unsavedSteps} thay đổi chưa lưu. Chuyển ngày sẽ hủy các thay đổi chưa lưu này. Bạn có muốn tiếp tục?`
        );
        if (!ok) return;
        setDraftState(null);
      }
      setSelectedDate(nextDate);
    },
    [selectedDate, isDirty, unsavedSteps]
  );

  const applyDraftMutation = useCallback(
    (mutator: (prev: DayDraftSnapshot) => DayDraftSnapshot) => {
      if (!schedule) return;
      setDraftState((prev) => {
        const base: DayDraftSnapshot =
          prev && prev.date === schedule.date
            ? prev.current
            : {
                day: toRawAssignmentsFromShift(schedule.day),
                night: toRawAssignmentsFromShift(schedule.night),
                pendingNewStaff: [],
              };
        const prevHistory = prev && prev.date === schedule.date ? prev.history : [];
        const next = mutator(base);
        return {
          date: schedule.date,
          current: next,
          history: [...prevHistory, base],
        };
      });
    },
    [schedule]
  );

  const handleUndoDraft = useCallback(() => {
    if (!draftState || draftState.date !== selectedDate) return;
    if (draftState.history.length <= 1) {
      setDraftState(null);
      notify("Đã hoàn tác về bản lịch đã lưu gần nhất.", "success");
      return;
    }
    const previous = draftState.history[draftState.history.length - 1];
    setDraftState({
      date: draftState.date,
      current: previous,
      history: draftState.history.slice(0, -1),
    });
    notify("Đã hoàn tác 1 thao tác.", "success");
  }, [draftState, selectedDate, notify]);

  const handleRestoreDraft = useCallback(() => {
    if (!isDirty) return;
    setDraftState(null);
    notify(
      `Đã khôi phục lịch trực ngày ${formatDateDDMMYYYY(selectedDate)} về bản đã lưu.`,
      "success"
    );
  }, [isDirty, selectedDate, notify]);

  // Hỗ trợ phím tắt Ctrl+Z / Cmd+Z để hoàn tác nhanh khi đang chỉnh sửa
  useEffect(() => {
    if (!isDirty || !isAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditingInput) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndoDraft();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDirty, isAdmin, handleUndoDraft]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchSchedule = useCallback(
    async (dateStr: string, silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setErrorMsg("");

      try {
        const res = await fetch(`/api/schedules?date=${dateStr}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "Không thể tải dữ liệu lịch trực.");
          return;
        }
        setSchedule(data);
        if (data.todayVN) setTodayVN(data.todayVN);
      } catch {
        setErrorMsg("Không thể kết nối máy chủ hoặc cơ sở dữ liệu.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  const fetchStaff = useCallback(async () => {
    try {
      const res = await fetch("/api/staff", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.staff)) {
        setStaffList(data.staff);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchSchedule(selectedDate);
  }, [selectedDate, fetchSchedule]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const selectedWeekMonday = getMondayOfWeek(selectedDate);

  useEffect(() => {
    if (viewMode !== "week-table") return;
    let active = true;
    setInlineWeekLoading(true);
    fetch(`/api/schedules?startDate=${selectedWeekMonday}&days=7`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setInlineWeekItems(Array.isArray(data.items) ? data.items : []);
      })
      .catch(() => {
        if (!active) return;
        setInlineWeekItems([]);
      })
      .finally(() => {
        if (active) setInlineWeekLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewMode, selectedWeekMonday, weekReloadKey]);

  // Tự động đồng bộ mỗi 60 giây để cập nhật khung giờ đang trực
  useEffect(() => {
    const interval = setInterval(() => {
      fetchSchedule(selectedDate, true);
    }, 60000);
    return () => clearInterval(interval);
  }, [selectedDate, fetchSchedule]);

  const handleLogout = async () => {
    if (isDirty) {
      const ok = window.confirm(
        `Bạn còn ${unsavedSteps} thay đổi chưa lưu. Đăng xuất sẽ hủy các thay đổi chưa lưu này. Tiếp tục?`
      );
      if (!ok) return;
      setDraftState(null);
    }
    await fetch("/api/auth/logout", { method: "POST" });
    setAdmin(null);
    notify("Đã đăng xuất. Chuyển về chế độ chỉ xem.", "success");
  };

  const handleSaveDraft = async () => {
    if (!draftState || draftState.date !== selectedDate) return;
    setSavingDraft(true);
    try {
      const res = await fetch("/api/schedules/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_day",
          date: selectedDate,
          daySlots: draftState.current.day.map((s) => ({
            id: s._id,
            personName: s.personName,
            phone: s.phone || "",
            role: s.role || "Trực ca",
            note: s.note || "",
            avatar: s.avatar || "",
            ...(typeof s.durationMinutes === "number" && s.durationMinutes > 0
              ? { durationMinutes: s.durationMinutes }
              : {}),
            ...(s.customStartTime && s.customEndTime
              ? {
                  customStartTime: s.customStartTime,
                  customEndTime: s.customEndTime,
                }
              : {}),
          })),
          nightSlots: draftState.current.night.map((s) => ({
            id: s._id,
            personName: s.personName,
            phone: s.phone || "",
            role: s.role || "Trực ca",
            note: s.note || "",
            avatar: s.avatar || "",
            ...(typeof s.durationMinutes === "number" && s.durationMinutes > 0
              ? { durationMinutes: s.durationMinutes }
              : {}),
            ...(s.customStartTime && s.customEndTime
              ? {
                  customStartTime: s.customStartTime,
                  customEndTime: s.customEndTime,
                }
              : {}),
          })),
          newStaff: draftState.current.pendingNewStaff,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(data.error || "Không thể lưu lịch trực.", "error");
        return;
      }
      setDraftState(null);
      setWeekReloadKey((k) => k + 1);
      await Promise.all([fetchSchedule(selectedDate, true), fetchStaff()]);
      notify(
        data.message ||
          `Đã lưu lịch trực ngày ${formatDateDDMMYYYY(selectedDate)} thành công.`,
        "success"
      );
    } catch {
      notify("Lỗi kết nối máy chủ khi lưu lịch trực.", "error");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmitAssignmentDraft = (
    mode: "add" | "edit",
    shiftType: ShiftType,
    payload: AssignmentDraftPayload,
    editingSlot?: ComputedSlot | null
  ) => {
    if (!displayedSchedule) return;
    const now = new Date();
    const matchedStaff = staffList.find(
      (s) =>
        (payload.staffId && s._id === payload.staffId) ||
        s.name === payload.personName
    );
    const resolvedAvatar =
      payload.avatar || matchedStaff?.avatar || editingSlot?.avatar || "";

    if (mode === "add") {
      const currentRaw =
        draftState && draftState.date === selectedDate
          ? draftState.current[shiftType]
          : toRawAssignmentsFromShift(displayedSchedule[shiftType]);
      const currentComputed = computeShiftSlots(
        selectedDate,
        shiftType,
        currentRaw
      );
      const recalc = computeDurationsAfterAddition(
        selectedDate,
        shiftType,
        currentComputed.slots,
        1,
        now
      );

      applyDraftMutation((prev) => {
        const list = prev[shiftType];
        const newItem: RawAssignment = {
          _id: makeClientSlotId(),
          staffId: payload.staffId || matchedStaff?._id || null,
          personName: payload.personName,
          phone: payload.phone,
          role: payload.role || "Trực ca",
          note: payload.note,
          avatar: resolvedAvatar,
          order: list.length,
        };
        const updatedList = applyDurationsToAssignments(
          [...list, newItem],
          recalc.durations
        );
        const nextPendingStaff = payload.saveToStaff
          ? [
              ...prev.pendingNewStaff.filter(
                (p) => p.personName !== payload.personName
              ),
              {
                personName: payload.personName,
                phone: payload.phone,
                role: payload.role,
              },
            ]
          : prev.pendingNewStaff;

        return {
          ...prev,
          [shiftType]: updatedList,
          pendingNewStaff: nextPendingStaff,
        };
      });

      notify(
        `Đã thêm tạm ${payload.personName} (${recalc.summaryPreview}). Nhấn 'Lưu thay đổi' để lưu chính thức.`,
        "success"
      );
    } else if (editingSlot) {
      applyDraftMutation((prev) => {
        let updatedList = prev[shiftType].map((item) =>
          item._id === editingSlot._id
            ? {
                ...item,
                personName: payload.personName,
                phone: payload.phone,
                role: payload.role,
                note: payload.note,
                avatar: resolvedAvatar,
              }
            : item
        );

        if (payload.manualTime) {
          if (payload.manualTime.resetToAuto) {
            updatedList = updatedList.map((item) => {
              if (item._id !== editingSlot._id) return item;
              const next = { ...item };
              delete next.customStartTime;
              delete next.customEndTime;
              return next;
            });
          } else {
            const edited = computeManualTimeEdit(
              selectedDate,
              shiftType,
              updatedList,
              editingSlot._id,
              payload.manualTime.startTime,
              payload.manualTime.endTime,
              payload.manualTime.adjustMode
            );
            if (edited.valid) {
              updatedList = edited.nextAssignments;
            }
          }
        }

        return {
          ...prev,
          [shiftType]: updatedList,
        };
      });

      const timeNote = payload.manualTime
        ? payload.manualTime.resetToAuto
          ? " (đã đặt lại giờ tự động)"
          : ` (${formatClockVietnamese(payload.manualTime.startTime)} – ${formatClockVietnamese(payload.manualTime.endTime)})`
        : "";
      notify(
        `Đã sửa tạm cho ${payload.personName}${timeNote}. Nhấn 'Lưu thay đổi' để lưu chính thức.`,
        "success"
      );
    }
  };

  const handleDeleteSlot = async (shiftType: ShiftType, slot: ComputedSlot) => {
    if (!displayedSchedule) return;
    const now = new Date();
    const currentRaw =
      draftState && draftState.date === selectedDate
        ? draftState.current[shiftType]
        : toRawAssignmentsFromShift(displayedSchedule[shiftType]);
    const { recalc } = deleteSlotFromDraftList(
      selectedDate,
      shiftType,
      currentRaw,
      slot._id,
      now
    );

    applyDraftMutation((prev) => {
      const res = deleteSlotFromDraftList(
        selectedDate,
        shiftType,
        prev[shiftType],
        slot._id,
        now
      );
      return {
        ...prev,
        [shiftType]: res.nextList,
      };
    });

    notify(
      recalc
        ? `Đã xóa tạm ${slot.personName}. ${recalc.summaryPreview}. Nhấn 'Lưu thay đổi' hoặc 'Khôi phục'.`
        : `Đã xóa tạm ${slot.personName}. Nhấn 'Lưu thay đổi' hoặc 'Khôi phục'.`,
      "success"
    );
  };

  const handleMoveSlot = async (
    slot: ComputedSlot,
    direction: "up" | "down"
  ) => {
    if (!displayedSchedule) return;
    const inDay = displayedSchedule.day.slots.some((s) => s._id === slot._id);
    const inNight = displayedSchedule.night.slots.some(
      (s) => s._id === slot._id
    );
    if (!inDay && !inNight) return;

    applyDraftMutation((prev) => ({
      ...prev,
      day: inDay ? moveAssignmentInList(prev.day, slot._id, direction) : prev.day,
      night: inNight
        ? moveAssignmentInList(prev.night, slot._id, direction)
        : prev.night,
    }));
  };

  const handleMoveRowBoth = async (
    daySlot: ComputedSlot,
    nightSlot: ComputedSlot,
    direction: "up" | "down"
  ) => {
    applyDraftMutation((prev) => ({
      ...prev,
      day: moveAssignmentInList(prev.day, daySlot._id, direction),
      night: moveAssignmentInList(prev.night, nightSlot._id, direction),
    }));
  };

  const handleDeleteRowBoth = async (
    daySlot: ComputedSlot,
    nightSlot: ComputedSlot
  ) => {
    if (!displayedSchedule) return;
    const now = new Date();
    applyDraftMutation((prev) => {
      const dayRes = deleteSlotFromDraftList(
        selectedDate,
        "day",
        prev.day,
        daySlot._id,
        now
      );
      const nightRes = deleteSlotFromDraftList(
        selectedDate,
        "night",
        prev.night,
        nightSlot._id,
        now
      );
      return {
        ...prev,
        day: dayRes.nextList,
        night: nightRes.nextList,
      };
    });

    notify(
      `Đã xóa tạm ${daySlot.personName} khỏi cả 2 ca (chưa tự lưu). Nhấn 'Lưu thay đổi' để xác nhận hoặc 'Khôi phục' nếu xóa nhầm.`,
      "success"
    );
  };

  const handleQuickFill = async (shiftType: ShiftType) => {
    const activeStaff = staffList.filter(
      (s) => !s.isAbsent && s.role !== "Vắng mặt"
    );
    if (activeStaff.length === 0) {
      notify("Không có nhân sự nào ở trạng thái Trực ca để điền.", "error");
      return;
    }

    const filled: RawAssignment[] = activeStaff.map((member, idx) => ({
      _id: makeClientSlotId(),
      staffId: member._id,
      personName: member.name,
      phone: member.phone || "",
      role: "Trực ca",
      note: "",
      avatar: member.avatar || "",
      order: idx,
    }));

    applyDraftMutation((prev) => ({
      ...prev,
      [shiftType]: filled,
    }));

    notify(
      `Đã điền tạm ${filled.length} người cho ${
        shiftType === "day" ? "Ca Sáng" : "Ca Đêm"
      }. Nhấn 'Lưu thay đổi' để lưu chính thức.`,
      "success"
    );
  };

  const handleCopyYesterday = async (shiftType?: ShiftType) => {
    const yesterday = addDaysToDateString(selectedDate, -1);
    try {
      const res = await fetch(`/api/schedules?date=${yesterday}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as DayScheduleResponse & { error?: string };
      if (!res.ok) {
        notify(data.error || "Không thể tải lịch hôm qua để sao chép.", "error");
        return;
      }

      const cloneFromComputed = (slots: ComputedSlot[]): RawAssignment[] =>
        slots.map((s, idx) => ({
          _id: makeClientSlotId(),
          staffId: s.staffId || null,
          personName: s.personName,
          phone: s.phone || "",
          role: s.role || "Trực ca",
          note: s.note || "",
          avatar: s.avatar || "",
          order: idx,
        }));

      const copyDay = !shiftType || shiftType === "day";
      const copyNight = !shiftType || shiftType === "night";
      const dayCloned = copyDay ? cloneFromComputed(data.day.slots) : [];
      const nightCloned = copyNight ? cloneFromComputed(data.night.slots) : [];

      if (dayCloned.length === 0 && nightCloned.length === 0) {
        notify(
          `Ngày ${formatDateDDMMYYYY(yesterday)} chưa có dữ liệu để sao chép.`,
          "error"
        );
        return;
      }

      applyDraftMutation((prev) => ({
        ...prev,
        day: copyDay && dayCloned.length > 0 ? dayCloned : prev.day,
        night: copyNight && nightCloned.length > 0 ? nightCloned : prev.night,
      }));

      notify(
        `Đã chép tạm lịch từ ngày ${formatDateDDMMYYYY(
          yesterday
        )}. Nhấn 'Lưu thay đổi' để lưu chính thức.`,
        "success"
      );
    } catch {
      notify("Lỗi kết nối máy chủ.", "error");
    }
  };

  const handleClearShift = async (shiftType: ShiftType) => {
    applyDraftMutation((prev) => ({
      ...prev,
      [shiftType]: [],
    }));
    notify(
      `Đã xóa tạm toàn bộ ${
        shiftType === "day" ? "Ca Sáng" : "Ca Đêm"
      }. Nhấn 'Khôi phục' để hoàn tác hoặc 'Lưu thay đổi' để xác nhận.`,
      "success"
    );
  };

  const handleResetShiftTimes = async (shiftType?: ShiftType) => {
    const stripTimes = (list: RawAssignment[]): RawAssignment[] =>
      list.map((item, idx) => {
        const copy: RawAssignment = { ...item, order: idx };
        delete copy.durationMinutes;
        delete copy.customStartTime;
        delete copy.customEndTime;
        return copy;
      });

    applyDraftMutation((prev) => ({
      ...prev,
      day: !shiftType || shiftType === "day" ? stripTimes(prev.day) : prev.day,
      night:
        !shiftType || shiftType === "night" ? stripTimes(prev.night) : prev.night,
    }));

    const label =
      shiftType === "day"
        ? "Ca Sáng"
        : shiftType === "night"
          ? "Ca Đêm"
          : "cả 2 ca";
    notify(
      `Đã đặt lại giờ chia tự động cho ${label}. Nhấn 'Lưu thay đổi' để xác nhận.`,
      "success"
    );
  };

  const handleClearWeek = async (weekStartDate: string) => {
    const weekEndDate = addDaysToDateString(weekStartDate, 6);
    const ok = window.confirm(
      `Xóa toàn bộ lịch trực tuần ${formatDateDDMMYYYY(
        weekStartDate
      )} – ${formatDateDDMMYYYY(weekEndDate)} (7 ngày, cả Ca Sáng & Ca Đêm)?`
    );
    if (!ok) return;

    try {
      const res = await fetch("/api/schedules/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "clear_week",
          startDate: weekStartDate,
          days: 7,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Không thể xóa lịch tuần.", "error");
        return;
      }
      setWeekReloadKey((k) => k + 1);
      await fetchSchedule(selectedDate, true);
      notify(
        data.message ||
          `Đã xóa lịch tuần ${formatDateDDMMYYYY(weekStartDate)} – ${formatDateDDMMYYYY(weekEndDate)}.`,
        "success"
      );
    } catch {
      notify("Lỗi kết nối máy chủ.", "error");
    }
  };

  const currentShiftPeopleCount =
    assignmentModal?.shiftType === "day"
      ? displayedSchedule?.day.peopleCount ?? 0
      : displayedSchedule?.night.peopleCount ?? 0;

  const currentShiftSlots =
    assignmentModal?.shiftType === "day"
      ? displayedSchedule?.day.slots ?? []
      : displayedSchedule?.night.slots ?? [];

  const currentShiftRawAssignments = useMemo<RawAssignment[]>(() => {
    if (!assignmentModal || !displayedSchedule) return [];
    if (draftState && draftState.date === selectedDate) {
      return draftState.current[assignmentModal.shiftType];
    }
    return toRawAssignmentsFromShift(
      displayedSchedule[assignmentModal.shiftType]
    );
  }, [assignmentModal, displayedSchedule, draftState, selectedDate]);

  const exportDocxHref = `/api/schedules/export-docx?startDate=${selectedWeekMonday}&days=7`;

  const openDeleteFromCard = (shiftType: ShiftType, slot: ComputedSlot) => {
    if (!displayedSchedule) return;
    const otherSlots =
      shiftType === "day"
        ? displayedSchedule.night.slots
        : displayedSchedule.day.slots;
    const matchingOther =
      otherSlots.find((s) => s.personName === slot.personName) || null;
    setDeleteTarget({
      date: displayedSchedule.date,
      daySlot: shiftType === "day" ? slot : matchingOther,
      nightSlot: shiftType === "night" ? slot : matchingOther,
      daySlots: displayedSchedule.day.slots,
      nightSlots: displayedSchedule.night.slots,
      dayPeopleCount: displayedSchedule.day.peopleCount,
      nightPeopleCount: displayedSchedule.night.peopleCount,
    });
  };

  const openContactForSlot = (
    shiftType: ShiftType,
    slot: ComputedSlot,
    isLive: boolean
  ) => {
    const matchedStaff = staffList.find((s) => s.name === slot.personName);
    const otherSlots =
      shiftType === "day"
        ? displayedSchedule?.night.slots ?? []
        : displayedSchedule?.day.slots ?? [];
    const matchingOther =
      otherSlots.find((s) => s.personName === slot.personName) || null;
    setContactTarget({
      personName: slot.personName,
      phone: slot.phone || matchedStaff?.phone || "",
      role: slot.role || matchedStaff?.role || "Trực ca",
      note: slot.note || "",
      avatar: slot.avatar || matchedStaff?.avatar || "",
      color: matchedStaff?.color,
      date: displayedSchedule?.date || selectedDate,
      daySlot: shiftType === "day" ? slot : matchingOther,
      nightSlot: shiftType === "night" ? slot : matchingOther,
      isLive,
    });
  };

  const enrichAndOpenContact = (target: PersonContactTarget) => {
    const matchedStaff = staffList.find((s) => s.name === target.personName);
    setContactTarget({
      ...target,
      phone: target.phone || matchedStaff?.phone || "",
      role: target.role || matchedStaff?.role || "Trực ca",
      avatar: target.avatar || matchedStaff?.avatar || "",
      color: target.color || matchedStaff?.color,
    });
  };

  return (
    <div className="min-h-screen pb-24 md:pb-10">
      {/* Thanh Header cố định hỗ trợ iPhone Safe Area */}
      <header className="safe-top sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          {/* Logo & Tên app */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                Lịch Trực 24/7
              </h1>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                Ca Sáng 06:00–18:00 • Ca Đêm 18:00–06:00 • Tự động cân bằng giờ
              </p>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden items-center gap-1 rounded-2xl bg-slate-100 p-1 md:flex">
            {(
              [
                { key: "schedule", label: "Lịch chính", icon: Calendar },
                { key: "week", label: "Tuần (7 ngày)", icon: CalendarDays },
                { key: "staff", label: "Nhân sự", icon: Users },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Trạng thái phân quyền (Chỉ xem vs Admin) */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {isAdmin ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Admin:</span>{" "}
                  {admin?.username}
                </span>
                <button
                  type="button"
                  onClick={() => setAuthModalMode("password")}
                  title="Đổi mật khẩu Admin"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
                >
                  <KeyRound className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Đăng xuất Admin"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </>
            ) : (
              <>
                <span className="hidden items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-600 sm:inline-flex">
                  <Eye className="h-3.5 w-3.5" />
                  Chế độ xem
                </span>
                <button
                  type="button"
                  onClick={() => setAuthModalMode("login")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Admin đăng nhập
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Nội dung chính */}
      <main className="mx-auto max-w-6xl px-4 pt-4">
        {/* Gợi ý cài đặt PWA cho iOS & Android */}
        <PwaInstaller />

        {/* Banner trực tuyến: Ai đang trực ngay lúc này */}
        {schedule?.activeNow && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-emerald-200 bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3.5 text-white shadow-sm">
            <button
              type="button"
              onClick={() =>
                enrichAndOpenContact({
                  personName: schedule.activeNow!.slot.personName,
                  phone: schedule.activeNow!.slot.phone,
                  role: schedule.activeNow!.slot.role,
                  note: schedule.activeNow!.slot.note,
                  avatar: schedule.activeNow!.slot.avatar,
                  date: schedule.activeNow!.date,
                  daySlot:
                    schedule.activeNow!.shiftType === "day"
                      ? schedule.activeNow!.slot
                      : null,
                  nightSlot:
                    schedule.activeNow!.shiftType === "night"
                      ? schedule.activeNow!.slot
                      : null,
                  isLive: true,
                })
              }
              className="flex items-center gap-3 text-left transition hover:opacity-95"
            >
              {schedule.activeNow.slot.avatar ? (
                <img
                  src={schedule.activeNow.slot.avatar}
                  alt={schedule.activeNow.slot.personName}
                  className="h-11 w-11 shrink-0 rounded-2xl border-2 border-white/40 object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/20">
                  <span className="h-3 w-3 rounded-full bg-white animate-pulse-soft" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-100">
                  <span>Đang trong ca trực hiện tại</span>
                  <span>•</span>
                  <span>{schedule.activeNow.shiftLabel}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-sm font-bold sm:text-base">
                  <span className="underline-offset-2 hover:underline">
                    {schedule.activeNow.slot.personName}
                  </span>
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 tabular-nums text-xs font-semibold">
                    {schedule.activeNow.slot.startTime} –{" "}
                    {schedule.activeNow.slot.endTime} (
                    {schedule.activeNow.slot.durationLabel})
                  </span>
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() =>
                enrichAndOpenContact({
                  personName: schedule.activeNow!.slot.personName,
                  phone: schedule.activeNow!.slot.phone,
                  role: schedule.activeNow!.slot.role,
                  note: schedule.activeNow!.slot.note,
                  avatar: schedule.activeNow!.slot.avatar,
                  date: schedule.activeNow!.date,
                  daySlot:
                    schedule.activeNow!.shiftType === "day"
                      ? schedule.activeNow!.slot
                      : null,
                  nightSlot:
                    schedule.activeNow!.shiftType === "night"
                      ? schedule.activeNow!.slot
                      : null,
                  isLive: true,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-2xl bg-white px-3.5 py-2 text-xs font-bold text-emerald-700 shadow-xs transition hover:bg-emerald-50"
            >
              <Phone className="h-3.5 w-3.5" />
              {schedule.activeNow.slot.phone ? "Liên hệ" : "Xem thông tin"}
            </button>
          </div>
        )}

        {activeTab === "schedule" && (
          <div className="space-y-4">
            {/* Thanh chọn ngày & tìm kiếm */}
            <div className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center justify-between gap-2 sm:justify-start">
                <button
                  type="button"
                  onClick={() =>
                    requestChangeDate(addDaysToDateString(selectedDate, -1))
                  }
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 active:scale-95"
                  title="Ngày hôm trước"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                <div className="flex flex-col items-center sm:items-start">
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => {
                        if (e.target.value) requestChangeDate(e.target.value);
                      }}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 tabular-nums text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                    {selectedDate !== todayVN && (
                      <button
                        type="button"
                        onClick={() => requestChangeDate(getVietnamDateString())}
                        className="rounded-xl bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        Hôm nay
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-medium capitalize text-slate-500">
                    {formatVietnameseFullDate(selectedDate)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    requestChangeDate(addDaysToDateString(selectedDate, 1))
                  }
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 active:scale-95"
                  title="Ngày hôm sau"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên người trực..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => fetchSchedule(selectedDate, true)}
                  disabled={refreshing}
                  title="Tải lại lịch trực"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            </div>

            {/* Thanh chọn ngày nhanh các ngày đã có lịch trong lich_truc_db */}
            {schedule?.availableDates && schedule.availableDates.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                  Lịch đã lưu:
                </span>
                {schedule.availableDates.map((d) => {
                  const [, mm, dd] = d.split("-");
                  const isActive = d === selectedDate;
                  const isToday = d === todayVN;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => requestChangeDate(d)}
                      className={`shrink-0 rounded-full px-3 py-1 tabular-nums text-xs font-semibold transition ${
                        isActive
                          ? "bg-blue-600 text-white shadow-xs"
                          : isToday
                            ? "border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100"
                            : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {dd}/{mm}
                      {isToday ? " (Hôm nay)" : ""}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Thanh chuyển chế độ Bảng ngày / Bảng cả tuần / Thẻ 2 ca + Xuất Word (.docx) + Xoay vòng tuần */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-3xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    viewMode === "table"
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Bảng ngày
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("week-table")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    viewMode === "week-table"
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Bảng cả tuần
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    viewMode === "cards"
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Thẻ 2 ca
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={exportDocxHref}
                  onClick={(e) => {
                    if (isDirty) {
                      const proceed = window.confirm(
                        "Bạn đang có thay đổi chưa lưu. File Word sẽ xuất theo dữ liệu đã lưu trên máy chủ. Nhấn OK để vẫn xuất, hoặc Cancel để quay lại bấm 'Lưu thay đổi' trước."
                      );
                      if (!proceed) e.preventDefault();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 active:scale-[0.98]"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Xuất Word (.docx)
                </a>

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowRotateModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-2xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98]"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      Tự xoay vòng tuần
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClearWeek(selectedWeekMonday)}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100 active:scale-[0.98]"
                      title="Xóa toàn bộ lịch 7 ngày của tuần đang xem"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa lịch tuần
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Bộ lọc nhanh Ca Sáng / Ca Đêm trên mobile (chỉ dùng ở chế độ Thẻ 2 ca) */}
            {viewMode === "cards" && (
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-200/70 p-1 lg:hidden">
                {(
                  [
                    { id: "all", label: "Cả ngày & đêm" },
                    { id: "day", label: "Ca Sáng (6h-18h)" },
                    { id: "night", label: "Ca Đêm (18h-6h)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMobileShiftFilter(opt.id)}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      mobileShiftFilter === opt.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Khung thông báo lỗi nếu mất kết nối DB */}
            {errorMsg && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => fetchSchedule(selectedDate)}
                  className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Thử lại
                </button>
              </div>
            )}

            {/* Thanh điều khiển Lưu / Khôi phục / Hoàn tác cho chỉnh sửa phía Client */}
            {isAdmin && viewMode !== "week-table" && (
              <div
                className={`sticky top-[65px] z-20 flex flex-wrap items-center justify-between gap-2.5 rounded-3xl border px-4 py-2.5 transition ${
                  isDirty
                    ? "border-amber-300 bg-amber-50/95 shadow-md backdrop-blur-md"
                    : "border-slate-200/90 bg-white/95 shadow-xs backdrop-blur-xs"
                }`}
              >
                <div className="flex items-center gap-2 text-xs">
                  {isDirty ? (
                    <>
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500 animate-pulse" />
                      <span className="font-bold text-amber-950">
                        Chưa lưu ({unsavedSteps} thao tác)
                      </span>
                      <span className="hidden text-amber-800 sm:inline">
                        • Thêm/sửa/xóa chỉ lưu khi bạn nhấn &ldquo;Lưu thay đổi&rdquo;
                      </span>
                    </>
                  ) : (
                    <span className="font-medium text-slate-500">
                      Chỉnh sửa tạm trên trình duyệt (không tự lưu khi xóa) • Nhấn{" "}
                      <strong className="text-slate-700">Lưu</strong> để xác nhận hoặc{" "}
                      <strong className="text-slate-700">Khôi phục</strong> nếu thao tác nhầm.
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {isDirty && (
                    <button
                      type="button"
                      disabled={savingDraft}
                      onClick={handleUndoDraft}
                      title="Hoàn tác 1 thao tác gần nhất (Ctrl+Z)"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100/70 active:scale-[0.98] disabled:opacity-50"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      Hoàn tác
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!isDirty || savingDraft}
                    onClick={handleRestoreDraft}
                    title="Khôi phục toàn bộ lịch ngày này về bản đã lưu gần nhất"
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-[0.98] ${
                      isDirty
                        ? "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                        : "border-slate-200 bg-slate-50 text-slate-400"
                    } disabled:cursor-not-allowed disabled:opacity-55`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Khôi phục
                  </button>

                  <button
                    type="button"
                    disabled={!isDirty || savingDraft}
                    onClick={handleSaveDraft}
                    title="Lưu tất cả thay đổi của ngày này vào cơ sở dữ liệu"
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold shadow-xs transition active:scale-[0.98] ${
                      isDirty
                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                        : "bg-slate-200 text-slate-500"
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingDraft ? "Đang lưu..." : "Lưu thay đổi"}
                  </button>
                </div>
              </div>
            )}

            {/* Bảng lịch trực (mặc định: Bảng ngày; có thể chuyển Bảng cả tuần tinh gọn hoặc Thẻ 2 ca) */}
            {viewMode === "week-table" ? (
              <WeekTableView
                startDate={selectedWeekMonday}
                items={inlineWeekItems}
                loading={inlineWeekLoading}
                todayVN={todayVN}
                selectedDate={selectedDate}
                activeNow={schedule?.activeNow}
                searchQuery={searchQuery}
                isAdmin={isAdmin}
                showNavHeader={true}
                onChangeStartDate={(newMon) => requestChangeDate(newMon)}
                onSelectDate={(date) => {
                  requestChangeDate(date);
                  setViewMode("table");
                }}
                onOpenRotateModal={() => setShowRotateModal(true)}
                onClearWeek={handleClearWeek}
              />
            ) : loading && !displayedSchedule ? (
              <div className="h-[460px] animate-pulse rounded-3xl border border-slate-200 bg-white" />
            ) : (
              displayedSchedule &&
              (viewMode === "table" ? (
                <ScheduleTableView
                  date={displayedSchedule.date}
                  day={displayedSchedule.day}
                  night={displayedSchedule.night}
                  isAdmin={isAdmin}
                  activeDaySlotId={activeDaySlotId}
                  activeNightSlotId={activeNightSlotId}
                  searchQuery={searchQuery}
                  onAddClick={(shiftType) =>
                    setAssignmentModal({
                      mode: "add",
                      shiftType,
                    })
                  }
                  onEditClick={(shiftType, slot) =>
                    setAssignmentModal({
                      mode: "edit",
                      shiftType,
                      editingSlot: slot,
                    })
                  }
                  onRequestDelete={(target) => setDeleteTarget(target)}
                  onPersonClick={(person) => enrichAndOpenContact(person)}
                  onMoveSlot={handleMoveSlot}
                  onMoveRowBoth={handleMoveRowBoth}
                  onQuickFill={handleQuickFill}
                  onCopyYesterday={handleCopyYesterday}
                  onResetShiftTimes={handleResetShiftTimes}
                />
              ) : (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {(mobileShiftFilter === "all" ||
                    mobileShiftFilter === "day") && (
                    <ShiftCard
                      shift={displayedSchedule.day}
                      isAdmin={isAdmin}
                      activeSlotId={activeDaySlotId}
                      searchQuery={searchQuery}
                      onAddClick={() =>
                        setAssignmentModal({
                          mode: "add",
                          shiftType: "day",
                        })
                      }
                      onEditClick={(slot) =>
                        setAssignmentModal({
                          mode: "edit",
                          shiftType: "day",
                          editingSlot: slot,
                        })
                      }
                      onRequestDeleteSlot={(slot) =>
                        openDeleteFromCard("day", slot)
                      }
                      onPersonClick={(slot, isLive) =>
                        openContactForSlot("day", slot, isLive)
                      }
                      onMoveSlot={handleMoveSlot}
                      onQuickFill={() => handleQuickFill("day")}
                      onCopyYesterday={() => handleCopyYesterday("day")}
                      onClearShift={() => handleClearShift("day")}
                      onResetShiftTimes={() => handleResetShiftTimes("day")}
                    />
                  )}

                  {(mobileShiftFilter === "all" ||
                    mobileShiftFilter === "night") && (
                    <ShiftCard
                      shift={displayedSchedule.night}
                      isAdmin={isAdmin}
                      activeSlotId={activeNightSlotId}
                      searchQuery={searchQuery}
                      onAddClick={() =>
                        setAssignmentModal({
                          mode: "add",
                          shiftType: "night",
                        })
                      }
                      onEditClick={(slot) =>
                        setAssignmentModal({
                          mode: "edit",
                          shiftType: "night",
                          editingSlot: slot,
                        })
                      }
                      onRequestDeleteSlot={(slot) =>
                        openDeleteFromCard("night", slot)
                      }
                      onPersonClick={(slot, isLive) =>
                        openContactForSlot("night", slot, isLive)
                      }
                      onMoveSlot={handleMoveSlot}
                      onQuickFill={() => handleQuickFill("night")}
                      onCopyYesterday={() => handleCopyYesterday("night")}
                      onClearShift={() => handleClearShift("night")}
                      onResetShiftTimes={() => handleResetShiftTimes("night")}
                    />
                  )}
                </div>
              ))
            )}

            {/* Chú thích quy tắc chia giờ thông minh */}
            <div className="rounded-3xl border border-slate-200/80 bg-white px-5 py-4 text-xs text-slate-600 shadow-xs">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <span className="font-bold text-slate-800">
                  Quy tắc tính giờ tự động:
                </span>
                <span>
                  • <strong>Ca Sáng:</strong> 06:00 – 18:00 (12h)
                </span>
                <span>
                  • <strong>Ca Đêm:</strong> 18:00 – 06:00 hôm sau (12h)
                </span>
                <span>
                  • <strong>Chuẩn 9 người:</strong> 3 ca đầu (6h–9h &amp;
                  18h–21h) <strong>1h00</strong> + 6 ca sau{" "}
                  <strong>1h30</strong>
                </span>
                <span>
                  • <strong>Vắng 1 người (8 người):</strong> cộng{" "}
                  <span className="font-semibold text-amber-700">+30 phút</span>{" "}
                  → tất cả 8 ca đều tròn <strong>1h30</strong>
                </span>
                <span>
                  • <strong>Vắng thêm / thêm người:</strong> tự động tăng / giảm
                  theo nấc tròn 30 phút (7 người: 4 ca 1h30 + 3 ca 2h00; 6
                  người: 2h00)
                </span>
                <span>
                  • <strong>Vắng đột xuất giữa ca:</strong> khi xóa người trực,{" "}
                  <strong>không cộng giờ</strong> vào người đã trực xong &amp;
                  đang trực — chỉ cộng giờ cho <strong>những người chưa trực</strong>
                </span>
                <span>
                  • <strong>Tự xoay vòng tuần:</strong> Chỉ cần dựa vào lịch{" "}
                  <strong>Chủ nhật tuần trước</strong>
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === "week" && (
          <WeekOverview
            selectedDate={selectedDate}
            todayVN={todayVN}
            savedStartDate={schedule?.savedStartDate}
            activeNow={schedule?.activeNow}
            isAdmin={isAdmin}
            reloadKey={weekReloadKey}
            onSelectDate={(date) => {
              requestChangeDate(date);
              setViewMode("table");
              setActiveTab("schedule");
            }}
            onOpenRotateModal={() => setShowRotateModal(true)}
            onClearWeek={handleClearWeek}
          />
        )}

        {activeTab === "staff" && (
          <StaffPanel
            staffList={staffList}
            isAdmin={isAdmin}
            onRefresh={async () => {
              await Promise.all([
                fetchStaff(),
                fetchSchedule(selectedDate, true),
              ]);
              setWeekReloadKey((k) => k + 1);
            }}
            onNotify={notify}
            onOpenContact={(person) => enrichAndOpenContact(person)}
          />
        )}
      </main>

      {/* Thanh điều hướng dưới cùng trên Mobile / iOS */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-3 px-2 py-1.5">
          {(
            [
              { key: "schedule", label: "Lịch chính", icon: Calendar },
              { key: "week", label: "7 ngày", icon: CalendarDays },
              { key: "staff", label: "Nhân sự", icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-semibold transition ${
                  active ? "text-blue-600" : "text-slate-500"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {authModalMode && (
        <AuthModal
          mode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onLoginSuccess={(loggedInAdmin) => {
            setAdmin(loggedInAdmin);
            notify(
              `Đăng nhập Admin (${loggedInAdmin.username}) thành công. Bạn đã có quyền thêm, sửa, xóa lịch trực.`,
              "success"
            );
          }}
          onPasswordSuccess={() => {
            notify("Đã cập nhật mật khẩu Admin thành công.", "success");
          }}
        />
      )}

      {assignmentModal && isAdmin && (
        <AssignmentModal
          mode={assignmentModal.mode}
          date={selectedDate}
          shiftType={assignmentModal.shiftType}
          currentPeopleCount={currentShiftPeopleCount}
          currentSlots={currentShiftSlots}
          currentRawAssignments={currentShiftRawAssignments}
          staffList={staffList}
          editingSlot={assignmentModal.editingSlot}
          onClose={() => setAssignmentModal(null)}
          onSubmitDraft={(payload) => {
            handleSubmitAssignmentDraft(
              assignmentModal.mode,
              assignmentModal.shiftType,
              payload,
              assignmentModal.editingSlot
            );
          }}
        />
      )}

      {contactTarget && (
        <PersonContactModal
          person={contactTarget}
          isAdmin={isAdmin}
          onClose={() => setContactTarget(null)}
          onJumpToStaff={() => setActiveTab("staff")}
        />
      )}

      {deleteTarget && isAdmin && (
        <DeleteSlotModal
          target={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleteDayOnly={async (slot) => {
            await handleDeleteSlot("day", slot);
          }}
          onDeleteNightOnly={async (slot) => {
            await handleDeleteSlot("night", slot);
          }}
          onDeleteBoth={async (daySlot, nightSlot) => {
            await handleDeleteRowBoth(daySlot, nightSlot);
          }}
        />
      )}

      {showRotateModal && isAdmin && (
        <RotateWeekModal
          selectedDate={selectedDate}
          todayVN={todayVN}
          onClose={() => setShowRotateModal(false)}
          onRotated={async (newStartDate, msg) => {
            setDraftState(null);
            setSelectedDate(newStartDate);
            setWeekReloadKey((k) => k + 1);
            await fetchSchedule(newStartDate, true);
            notify(msg, "success");
          }}
        />
      )}

      {/* Toast thông báo */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 w-[92%] max-w-md -translate-x-1/2 md:bottom-6">
          <div
            className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold text-white shadow-xl ${
              toast.type === "success" ? "bg-slate-900" : "bg-red-600"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-white" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
