import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  computeDurationsAfterDeletion,
  parseCustomTimeRange,
  type ShiftType,
} from "@/lib/shift-calculator";
import {
  buildComputedShiftFromDoc,
  ensureMaterializedDayEntry,
  getScheduleDataDoc,
  parseLegacySlotId,
  saveScheduleDataDoc,
  syncLegacyAssignmentsArray,
  type SavedDayEntry,
  type ScheduleDataDoc,
} from "@/lib/app-config-store";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function locateSlot(
  doc: ScheduleDataDoc,
  id: string
): {
  date: string;
  shiftType: ShiftType;
  entry: SavedDayEntry;
  index: number;
} | null {
  // 1. Tìm trong daySlots / nightSlots đã materialize
  for (const dayEntry of doc.savedSchedule?.days ?? []) {
    if (Array.isArray(dayEntry.daySlots)) {
      const idx = dayEntry.daySlots.findIndex((s) => s.id === id);
      if (idx !== -1) {
        const entry = ensureMaterializedDayEntry(doc, dayEntry.date);
        return { date: dayEntry.date, shiftType: "day", entry, index: idx };
      }
    }
    if (Array.isArray(dayEntry.nightSlots)) {
      const idx = dayEntry.nightSlots.findIndex((s) => s.id === id);
      if (idx !== -1) {
        const entry = ensureMaterializedDayEntry(doc, dayEntry.date);
        return { date: dayEntry.date, shiftType: "night", entry, index: idx };
      }
    }
  }

  // 2. Trường hợp slot sinh trực tiếp từ mảng legacy assignments / specialDays
  const legacy = parseLegacySlotId(id);
  if (legacy) {
    const entry = ensureMaterializedDayEntry(doc, legacy.date);
    const list =
      legacy.shiftType === "day" ? entry.daySlots! : entry.nightSlots!;
    if (legacy.index >= 0 && legacy.index < list.length) {
      return {
        date: legacy.date,
        shiftType: legacy.shiftType,
        entry,
        index: legacy.index,
      };
    }
  }

  return null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const doc = await getScheduleDataDoc();
    const located = locateSlot(doc, id);

    if (!located) {
      return NextResponse.json(
        { error: "Không tìm thấy phân công trực này." },
        { status: 404 }
      );
    }

    const { date, shiftType, entry, index } = located;
    const list = shiftType === "day" ? entry.daySlots! : entry.nightSlots!;
    const target = list[index];

    if (typeof body.personName === "string") {
      const trimmed = body.personName.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Tên người trực không được để trống." },
          { status: 400 }
        );
      }
      target.personName = trimmed;
    }
    if (typeof body.phone === "string") {
      target.phone = body.phone.trim();
    }
    if (typeof body.role === "string") {
      target.role = body.role.trim();
    }
    if (typeof body.note === "string") {
      target.note = body.note.trim();
    }
    if (body.customStartTime === null || body.customEndTime === null) {
      delete target.customStartTime;
      delete target.customEndTime;
    } else if (
      typeof body.customStartTime === "string" ||
      typeof body.customEndTime === "string"
    ) {
      const parsedRange = parseCustomTimeRange(
        shiftType,
        typeof body.customStartTime === "string" ? body.customStartTime : "",
        typeof body.customEndTime === "string" ? body.customEndTime : ""
      );
      if (!parsedRange) {
        return NextResponse.json(
          { error: "Khung giờ trực tùy chỉnh không hợp lệ (giờ kết thúc phải sau giờ bắt đầu)." },
          { status: 400 }
        );
      }
      target.customStartTime = parsedRange.startTime;
      target.customEndTime = parsedRange.endTime;
    }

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

    if (body.move === "up" && index > 0) {
      const [item] = list.splice(index, 1);
      list.splice(index - 1, 0, item);
    } else if (body.move === "down" && index < list.length - 1) {
      const [item] = list.splice(index, 1);
      list.splice(index + 1, 0, item);
    } else if (typeof body.newIndex === "number") {
      const clamped = Math.max(
        0,
        Math.min(list.length - 1, Math.floor(body.newIndex))
      );
      if (clamped !== index) {
        const [item] = list.splice(index, 1);
        list.splice(clamped, 0, item);
      }
    }

    // Nếu ca đang có khung giờ tùy chỉnh, giữ nguyên thời lượng theo từng vị trí khi đổi thứ tự người
    if (prevDurationsByPosition) {
      list.forEach((slotItem, idx) => {
        const dur = prevDurationsByPosition[idx];
        if (typeof dur === "number" && dur > 0) {
          slotItem.durationMinutes = dur;
        } else {
          delete slotItem.durationMinutes;
        }
      });
    }
    if (prevCustomTimesByPosition) {
      list.forEach((slotItem, idx) => {
        const custom = prevCustomTimesByPosition[idx];
        if (custom) {
          slotItem.customStartTime = custom.start;
          slotItem.customEndTime = custom.end;
        } else {
          delete slotItem.customStartTime;
          delete slotItem.customEndTime;
        }
      });
    }

    syncLegacyAssignmentsArray(entry);
    await saveScheduleDataDoc(doc, auth.admin.username);

    return NextResponse.json({
      success: true,
      shift: buildComputedShiftFromDoc(doc, date, shiftType),
    });
  } catch (error) {
    console.error("PATCH /api/schedules/assignments/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật phân công trực." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const doc = await getScheduleDataDoc();
    const located = locateSlot(doc, id);

    if (!located) {
      return NextResponse.json(
        { error: "Không tìm thấy phân công trực cần xóa." },
        { status: 404 }
      );
    }

    const { date, shiftType, entry, index } = located;
    const list = shiftType === "day" ? entry.daySlots! : entry.nightSlots!;

    // Tính trạng thái các ca trước khi xóa để không cộng giờ vào ca đã trực xong & đang trực
    const currentShiftSummary = buildComputedShiftFromDoc(doc, date, shiftType);
    const recalc = computeDurationsAfterDeletion(
      date,
      shiftType,
      currentShiftSummary.slots,
      index,
      new Date()
    );

    list.splice(index, 1);

    if (recalc.durations) {
      list.forEach((slotItem, i) => {
        const dur = recalc.durations![i];
        if (typeof dur === "number" && dur > 0) {
          slotItem.durationMinutes = dur;
        } else {
          delete slotItem.durationMinutes;
        }
      });
    } else {
      list.forEach((slotItem) => {
        delete slotItem.durationMinutes;
      });
    }

    syncLegacyAssignmentsArray(entry);
    await saveScheduleDataDoc(doc, auth.admin.username);

    return NextResponse.json({
      success: true,
      shift: buildComputedShiftFromDoc(doc, date, shiftType),
      recalc,
    });
  } catch (error) {
    console.error("DELETE /api/schedules/assignments/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa phân công trực." },
      { status: 500 }
    );
  }
}
