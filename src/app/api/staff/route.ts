import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  encodeStaffId,
  getScheduleDataDoc,
  getStaffViewList,
  normalizeStaffDutyStatus,
  sanitizeAvatarInput,
  saveScheduleDataDoc,
  setStaffAbsentInDoc,
} from "@/lib/app-config-store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const doc = await getScheduleDataDoc();
    return NextResponse.json({
      staff: getStaffViewList(doc),
    });
  } catch (error) {
    console.error("GET /api/staff error:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách nhân sự từ lich_truc_db." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").trim();
    const role = normalizeStaffDutyStatus(body.role);
    const isAbsent = role === "Vắng mặt";
    const color =
      typeof body.color === "string" && body.color.startsWith("#")
        ? body.color
        : "#2563eb";
    let avatar = "";
    try {
      avatar = sanitizeAvatarInput(body.avatar);
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "Ảnh đại diện không hợp lệ." },
        { status: 400 }
      );
    }

    if (!name) {
      return NextResponse.json(
        { error: "Vui lòng nhập họ tên nhân sự." },
        { status: 400 }
      );
    }

    const doc = await getScheduleDataDoc();
    if (doc.staff.some((s) => s.toLowerCase() === name.toLowerCase())) {
      return NextResponse.json(
        { error: `Nhân sự "${name}" đã tồn tại trong danh sách.` },
        { status: 409 }
      );
    }

    doc.staff.push(name);
    if (doc.savedSchedule && Array.isArray(doc.savedSchedule.staff)) {
      if (!doc.savedSchedule.staff.includes(name)) {
        doc.savedSchedule.staff.push(name);
      }
    }

    doc.staffMeta = doc.staffMeta ?? {};
    doc.staffMeta[name] = { phone, role, color, avatar };
    setStaffAbsentInDoc(doc, name, isAbsent);

    await saveScheduleDataDoc(doc, auth.admin.username);

    return NextResponse.json(
      {
        success: true,
        staff: {
          _id: encodeStaffId(name),
          name,
          phone,
          role,
          isAbsent,
          color,
          avatar,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/staff error:", error);
    return NextResponse.json(
      { error: "Không thể thêm nhân sự mới." },
      { status: 500 }
    );
  }
}
