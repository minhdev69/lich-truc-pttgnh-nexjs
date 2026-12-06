import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  decodeStaffId,
  encodeStaffId,
  getScheduleDataDoc,
  isStaffAbsentInDoc,
  normalizeStaffDutyStatus,
  sanitizeAvatarInput,
  saveScheduleDataDoc,
  setStaffAbsentInDoc,
} from "@/lib/app-config-store";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const oldName = decodeStaffId(id);
    const body = await request.json().catch(() => ({}));

    const doc = await getScheduleDataDoc();
    const idx = doc.staff.findIndex((s) => s === oldName);
    if (idx === -1) {
      return NextResponse.json(
        { error: "Không tìm thấy nhân sự." },
        { status: 404 }
      );
    }

    const newName =
      typeof body.name === "string" && body.name.trim().length > 0
        ? body.name.trim()
        : oldName;

    doc.staff[idx] = newName;
    if (doc.savedSchedule && Array.isArray(doc.savedSchedule.staff)) {
      const sIdx = doc.savedSchedule.staff.findIndex((s) => s === oldName);
      if (sIdx !== -1) doc.savedSchedule.staff[sIdx] = newName;
    }

    doc.staffMeta = doc.staffMeta ?? {};
    const prevMeta = doc.staffMeta[oldName] ?? {};

    let nextAvatar = prevMeta.avatar || "";
    if (body.avatar !== undefined) {
      try {
        nextAvatar = sanitizeAvatarInput(body.avatar);
      } catch (e) {
        return NextResponse.json(
          {
            error:
              e instanceof Error ? e.message : "Ảnh đại diện không hợp lệ.",
          },
          { status: 400 }
        );
      }
    }

    const nextPhone =
      typeof body.phone === "string" ? body.phone.trim() : prevMeta.phone || "";
    const nextRole =
      typeof body.role === "string"
        ? normalizeStaffDutyStatus(body.role)
        : isStaffAbsentInDoc(doc, oldName)
          ? "Vắng mặt"
          : "Trực ca";
    const nextIsAbsent = nextRole === "Vắng mặt";
    const nextColor =
      typeof body.color === "string"
        ? body.color.trim()
        : prevMeta.color || "#2563eb";

    if (newName !== oldName) {
      delete doc.staffMeta[oldName];
      setStaffAbsentInDoc(doc, oldName, false);
    }
    doc.staffMeta[newName] = {
      phone: nextPhone,
      role: nextRole,
      color: nextColor,
      avatar: nextAvatar,
    };
    setStaffAbsentInDoc(doc, newName, nextIsAbsent);

    // Đồng bộ tên / SĐT / ảnh đại diện mới vào các lịch trực đã lưu
    for (const dayEntry of doc.savedSchedule?.days ?? []) {
      if (newName !== oldName && Array.isArray(dayEntry.assignments)) {
        dayEntry.assignments = dayEntry.assignments.map((n) =>
          n === oldName ? newName : n
        );
      }
      for (const slotList of [dayEntry.daySlots, dayEntry.nightSlots]) {
        if (!Array.isArray(slotList)) continue;
        for (const slot of slotList) {
          if (slot.personName === oldName || slot.personName === newName) {
            slot.personName = newName;
            slot.phone = nextPhone;
            slot.role = nextRole;
            slot.avatar = nextAvatar;
          }
        }
      }
    }

    await saveScheduleDataDoc(doc, auth.admin.username);

    return NextResponse.json({
      success: true,
      staff: {
        _id: encodeStaffId(newName),
        name: newName,
        phone: nextPhone,
        role: nextRole,
        isAbsent: nextIsAbsent,
        color: nextColor,
        avatar: nextAvatar,
      },
    });
  } catch (error) {
    console.error("PATCH /api/staff/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin nhân sự." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const name = decodeStaffId(id);

    const doc = await getScheduleDataDoc();
    const before = doc.staff.length;
    doc.staff = doc.staff.filter((s) => s !== name);

    if (doc.staff.length === before) {
      return NextResponse.json(
        { error: "Không tìm thấy nhân sự." },
        { status: 404 }
      );
    }

    if (doc.savedSchedule && Array.isArray(doc.savedSchedule.staff)) {
      doc.savedSchedule.staff = doc.savedSchedule.staff.filter(
        (s) => s !== name
      );
    }
    if (doc.staffMeta && doc.staffMeta[name]) {
      delete doc.staffMeta[name];
    }
    setStaffAbsentInDoc(doc, name, false);

    await saveScheduleDataDoc(doc, auth.admin.username);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/staff/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa nhân sự." },
      { status: 500 }
    );
  }
}
