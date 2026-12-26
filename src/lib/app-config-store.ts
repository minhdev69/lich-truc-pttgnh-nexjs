import crypto from "crypto";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import {
  computeShiftSlots,
  isValidClockTime,
  type ComputedShiftSummary,
  type RawAssignment,
  type ShiftType,
} from "@/lib/shift-calculator";

export interface SlotItemStored {
  id: string;
  personName: string;
  phone?: string;
  role?: string;
  note?: string;
  avatar?: string;
  durationMinutes?: number;
  customStartTime?: string;
  customEndTime?: string;
}

export interface StaffMetaStored {
  phone?: string;
  role?: string;
  color?: string;
  avatar?: string;
}

export interface SavedDayEntry {
  date: string;
  assignments: string[];
  daySlots?: SlotItemStored[];
  nightSlots?: SlotItemStored[];
}

export interface SpecialDayEntry {
  date: string;
  staff: string[];
  dayMinutes?: number;
  nightMinutes?: number;
}

export interface ScheduleDataDoc {
  _id: string;
  staff: string[];
  absent: string[];
  startDate?: string;
  numDays?: number;
  specialDays?: SpecialDayEntry[];
  savedSchedule?: {
    startDate?: string;
    numDays?: number;
    staff?: string[];
    absent?: string[];
    days?: SavedDayEntry[];
  };
  staffMeta?: Record<string, StaffMetaStored>;
  updatedAt?: string;
  updatedBy?: string;
}

interface AuthConfigDoc {
  _id: string;
  password: string;
}

export interface StaffViewItem {
  _id: string;
  name: string;
  phone: string;
  role: "Trực ca" | "Vắng mặt";
  isAbsent: boolean;
  color: string;
  avatar: string;
}

export type StaffDutyStatus = "Trực ca" | "Vắng mặt";

export function normalizeStaffDutyStatus(value: unknown): StaffDutyStatus {
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (
      normalized === "vắng mặt" ||
      normalized === "vang mat" ||
      normalized === "absent" ||
      normalized === "nghỉ" ||
      normalized === "nghi"
    ) {
      return "Vắng mặt";
    }
  }
  return "Trực ca";
}

export function isStaffAbsentInDoc(
  doc: ScheduleDataDoc,
  personName: string
): boolean {
  const inAbsentArray = (doc.absent ?? []).includes(personName);
  const roleIsAbsent =
    normalizeStaffDutyStatus(doc.staffMeta?.[personName]?.role) === "Vắng mặt";
  return inAbsentArray || roleIsAbsent;
}

export function setStaffAbsentInDoc(
  doc: ScheduleDataDoc,
  personName: string,
  isAbsent: boolean
): void {
  const nextAbsent = new Set(doc.absent ?? []);
  if (isAbsent) {
    nextAbsent.add(personName);
  } else {
    nextAbsent.delete(personName);
  }
  doc.absent = Array.from(nextAbsent);

  if (doc.savedSchedule) {
    const savedAbsent = new Set(doc.savedSchedule.absent ?? []);
    if (isAbsent) {
      savedAbsent.add(personName);
    } else {
      savedAbsent.delete(personName);
    }
    doc.savedSchedule.absent = Array.from(savedAbsent);
  }
}

export function sanitizeAvatarInput(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length > 260_000) {
    throw new Error("Ảnh đại diện quá lớn (tối đa ~200KB sau khi nén).");
  }
  const isDataImg = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed
  );
  const isHttpUrl = /^https?:\/\/.+/i.test(trimmed);
  if (!isDataImg && !isHttpUrl) {
    throw new Error(
      "Ảnh đại diện phải là ảnh tải lên hoặc đường dẫn http(s) hợp lệ."
    );
  }
  return trimmed;
}

const AVATAR_COLORS = [
  "#2563eb",
  "#0891b2",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#db2777",
  "#dc2626",
  "#4f46e5",
];

function deterministicColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function encodeStaffId(name: string): string {
  return Buffer.from(name, "utf8").toString("base64url");
}

export function decodeStaffId(id: string): string {
  return Buffer.from(id, "base64url").toString("utf8");
}

export function makeLegacySlotId(
  date: string,
  shiftType: ShiftType,
  index: number
): string {
  return `slot_${date}_${shiftType}_${index}`;
}

export function parseLegacySlotId(
  id: string
): { date: string; shiftType: ShiftType; index: number } | null {
  const m = /^slot_(\d{4}-\d{2}-\d{2})_(day|night)_(\d+)$/.exec(id);
  if (!m) return null;
  return {
    date: m[1],
    shiftType: m[2] as ShiftType,
    index: Number(m[3]),
  };
}

interface AppConfigRecord {
  _id: string;
  [key: string]: unknown;
}

async function getAppConfigCollection() {
  const conn = await connectDB();
  const db = conn.connection.db;
  if (!db) {
    throw new Error("Chưa khởi tạo kết nối database lich_truc_db.");
  }
  return db.collection<AppConfigRecord>("app_config");
}

export async function verifyConfigAdminPassword(
  inputPassword: string
): Promise<boolean> {
  const col = await getAppConfigCollection();
  const doc = (await col.findOne({ _id: "auth" })) as unknown as AuthConfigDoc | null;

  if (!doc || !doc.password) {
    // Khởi tạo mặc định nếu DB hoàn toàn trống
    const fallback = process.env.DEFAULT_ADMIN_PASSWORD || "itk62";
    await col.updateOne(
      { _id: "auth" },
      { $setOnInsert: { _id: "auth", password: fallback } },
      { upsert: true }
    );
    return inputPassword === fallback;
  }

  // Hỗ trợ cả mật khẩu plain-text sẵn có trong lich_truc_db ("itk62") và bcrypt hash
  if (/^\$2[aby]\$\d{2}\$/.test(doc.password)) {
    return bcrypt.compare(inputPassword, doc.password);
  }
  return inputPassword === doc.password;
}

export async function updateConfigAdminPassword(
  newPassword: string
): Promise<void> {
  const col = await getAppConfigCollection();
  await col.updateOne(
    { _id: "auth" },
    { $set: { password: newPassword } },
    { upsert: true }
  );
}

export async function getScheduleDataDoc(): Promise<ScheduleDataDoc> {
  const col = await getAppConfigCollection();
  const doc = (await col.findOne({
    _id: "schedule_data",
  })) as unknown as ScheduleDataDoc | null;

  if (!doc) {
    const emptyDoc: ScheduleDataDoc = {
      _id: "schedule_data",
      staff: [],
      absent: [],
      specialDays: [],
      savedSchedule: { days: [] },
      staffMeta: {},
    };
    await col.insertOne(emptyDoc as unknown as AppConfigRecord);
    return emptyDoc;
  }

  return {
    ...doc,
    staff: Array.isArray(doc.staff) ? doc.staff : [],
    absent: Array.isArray(doc.absent) ? doc.absent : [],
    specialDays: Array.isArray(doc.specialDays) ? doc.specialDays : [],
    savedSchedule: doc.savedSchedule ?? { days: [] },
    staffMeta: doc.staffMeta ?? {},
  };
}

export async function saveScheduleDataDoc(
  doc: ScheduleDataDoc,
  updatedBy?: string
): Promise<void> {
  const col = await getAppConfigCollection();
  const payload = {
    staff: doc.staff,
    absent: doc.absent ?? [],
    startDate: doc.startDate,
    numDays: doc.numDays,
    specialDays: doc.specialDays ?? [],
    savedSchedule: doc.savedSchedule ?? { days: [] },
    staffMeta: doc.staffMeta ?? {},
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy || doc.updatedBy || "admin",
  };

  await col.updateOne(
    { _id: "schedule_data" },
    { $set: payload },
    { upsert: true }
  );
}

function hydrateNamesToSlots(
  names: string[],
  date: string,
  shiftType: ShiftType,
  staffMeta: Record<string, StaffMetaStored>
): SlotItemStored[] {
  return names.map((name, idx) => {
    const meta = staffMeta[name] || {};
    return {
      id: makeLegacySlotId(date, shiftType, idx),
      personName: name,
      phone: meta.phone || "",
      role: meta.role || "Trực ca",
      note: "",
      avatar: meta.avatar || "",
    };
  });
}

export function extractSlotsForDate(
  doc: ScheduleDataDoc,
  date: string,
  shiftType: ShiftType
): SlotItemStored[] {
  const staffMeta = doc.staffMeta ?? {};
  const days = doc.savedSchedule?.days ?? [];
  const dayEntry = days.find((d) => d.date === date);

  if (dayEntry) {
    const customSlots =
      shiftType === "day" ? dayEntry.daySlots : dayEntry.nightSlots;
    if (Array.isArray(customSlots)) {
      return customSlots.map((s) => {
        const meta = staffMeta[s.personName];
        const hasValidDuration =
          typeof s.durationMinutes === "number" &&
          Number.isFinite(s.durationMinutes) &&
          s.durationMinutes > 0;
        const hasValidCustomTimes =
          isValidClockTime(s.customStartTime) && isValidClockTime(s.customEndTime);
        return {
          id: s.id || crypto.randomUUID(),
          personName: s.personName,
          phone: s.phone || meta?.phone || "",
          role:
            (s.role && s.role !== "Trực ca" ? s.role : meta?.role) ||
            s.role ||
            "Trực ca",
          note: s.note ?? "",
          avatar: s.avatar || meta?.avatar || "",
          ...(hasValidDuration
            ? { durationMinutes: Math.round(s.durationMinutes!) }
            : {}),
          ...(hasValidCustomTimes
            ? {
                customStartTime: s.customStartTime!.trim(),
                customEndTime: s.customEndTime!.trim(),
              }
            : {}),
        };
      });
    }
    const baseNames = Array.isArray(dayEntry.assignments)
      ? dayEntry.assignments
      : [];
    return hydrateNamesToSlots(baseNames, date, shiftType, staffMeta);
  }

  const special = (doc.specialDays ?? []).find((s) => s.date === date);
  if (special && Array.isArray(special.staff)) {
    return hydrateNamesToSlots(special.staff, date, shiftType, staffMeta);
  }

  return [];
}

export function buildComputedShiftFromDoc(
  doc: ScheduleDataDoc,
  date: string,
  shiftType: ShiftType
): ComputedShiftSummary {
  const slots = extractSlotsForDate(doc, date, shiftType);
  const raw: RawAssignment[] = slots.map((s, idx) => ({
    _id: s.id,
    staffId: encodeStaffId(s.personName),
    personName: s.personName,
    phone: s.phone || "",
    role: s.role || "",
    note: s.note || "",
    avatar: s.avatar || "",
    order: idx,
    ...(typeof s.durationMinutes === "number" && s.durationMinutes > 0
      ? { durationMinutes: s.durationMinutes }
      : {}),
    ...(isValidClockTime(s.customStartTime) && isValidClockTime(s.customEndTime)
      ? {
          customStartTime: s.customStartTime.trim(),
          customEndTime: s.customEndTime.trim(),
        }
      : {}),
  }));

  return computeShiftSlots(date, shiftType, raw, {
    updatedAt: doc.updatedAt,
    updatedBy: doc.updatedBy,
  });
}

/**
 * Đảm bảo ngày `date` tồn tại trong `doc.savedSchedule.days` với cả `daySlots` và `nightSlots`
 * để khi chỉnh sửa 1 ca (Sáng hoặc Đêm) không làm mất dữ liệu ca còn lại.
 */
export function ensureMaterializedDayEntry(
  doc: ScheduleDataDoc,
  date: string
): SavedDayEntry {
  if (!doc.savedSchedule) {
    doc.savedSchedule = {
      startDate: doc.startDate || date,
      numDays: doc.numDays || 7,
      staff: [...doc.staff],
      absent: [...(doc.absent ?? [])],
      days: [],
    };
  }
  if (!Array.isArray(doc.savedSchedule.days)) {
    doc.savedSchedule.days = [];
  }

  const staffMeta = doc.staffMeta ?? {};
  let entry = doc.savedSchedule.days.find((d) => d.date === date);

  if (!entry) {
    const special = (doc.specialDays ?? []).find((s) => s.date === date);
    const baseNames = special && Array.isArray(special.staff) ? [...special.staff] : [];
    entry = {
      date,
      assignments: baseNames,
      daySlots: hydrateNamesToSlots(baseNames, date, "day", staffMeta).map(
        (s) => ({ ...s, id: crypto.randomUUID() })
      ),
      nightSlots: hydrateNamesToSlots(baseNames, date, "night", staffMeta).map(
        (s) => ({ ...s, id: crypto.randomUUID() })
      ),
    };
    doc.savedSchedule.days.push(entry);
    doc.savedSchedule.days.sort((a, b) => a.date.localeCompare(b.date));
    return entry;
  }

  const baseNames = Array.isArray(entry.assignments) ? entry.assignments : [];
  if (!Array.isArray(entry.daySlots)) {
    entry.daySlots = hydrateNamesToSlots(baseNames, date, "day", staffMeta).map(
      (s) => ({ ...s, id: crypto.randomUUID() })
    );
  }
  if (!Array.isArray(entry.nightSlots)) {
    entry.nightSlots = hydrateNamesToSlots(
      baseNames,
      date,
      "night",
      staffMeta
    ).map((s) => ({ ...s, id: crypto.randomUUID() }));
  }

  return entry;
}

export function syncLegacyAssignmentsArray(entry: SavedDayEntry): void {
  if (Array.isArray(entry.daySlots) && entry.daySlots.length > 0) {
    entry.assignments = entry.daySlots.map((s) => s.personName);
  } else if (Array.isArray(entry.nightSlots)) {
    entry.assignments = entry.nightSlots.map((s) => s.personName);
  } else {
    entry.assignments = [];
  }
}

export function getStaffViewList(doc: ScheduleDataDoc): StaffViewItem[] {
  const staffMeta = doc.staffMeta ?? {};
  const uniqueNames = Array.from(
    new Set(
      (doc.staff ?? [])
        .map((n) => String(n).trim())
        .filter((n) => n.length > 0)
    )
  );

  return uniqueNames.map((name) => {
    const meta = staffMeta[name] || {};
    const isAbsent = isStaffAbsentInDoc(doc, name);
    return {
      _id: encodeStaffId(name),
      name,
      phone: meta.phone || "",
      role: isAbsent ? "Vắng mặt" : "Trực ca",
      isAbsent,
      color: meta.color || deterministicColor(name),
      avatar: meta.avatar || "",
    };
  });
}

export function getAvailableScheduleDates(doc: ScheduleDataDoc): string[] {
  const dateSet = new Set<string>();
  for (const d of doc.savedSchedule?.days ?? []) {
    if (d.date) dateSet.add(d.date);
  }
  for (const s of doc.specialDays ?? []) {
    if (s.date) dateSet.add(s.date);
  }
  return Array.from(dateSet).sort();
}
