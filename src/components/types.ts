import type {
  ComputedShiftSummary,
  ComputedSlot,
  ShiftType,
} from "@/lib/shift-calculator";

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  role: "admin";
}

export interface StaffMember {
  _id: string;
  name: string;
  phone: string;
  role: "Trực ca" | "Vắng mặt" | string;
  isAbsent?: boolean;
  color: string;
  avatar?: string;
}

export interface ActiveNowInfo {
  date: string;
  shiftType: ShiftType;
  shiftLabel: string;
  slot: ComputedSlot;
}

export interface DayScheduleResponse {
  date: string;
  todayVN: string;
  day: ComputedShiftSummary;
  night: ComputedShiftSummary;
  activeNow: ActiveNowInfo | null;
  savedStartDate?: string | null;
  availableDates?: string[];
}

export interface WeekScheduleItem {
  date: string;
  day: ComputedShiftSummary;
  night: ComputedShiftSummary;
}
