import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import type { ShiftType } from "@/lib/shift-calculator";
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
    list.splice(index, 1);

    syncLegacyAssignmentsArray(entry);
    await saveScheduleDataDoc(doc, auth.admin.username);

    return NextResponse.json({
      success: true,
      shift: buildComputedShiftFromDoc(doc, date, shiftType),
    });
  } catch (error) {
    console.error("DELETE /api/schedules/assignments/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa phân công trực." },
      { status: 500 }
    );
  }
}
