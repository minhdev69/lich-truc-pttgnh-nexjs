import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  updateConfigAdminPassword,
  verifyConfigAdminPassword,
} from "@/lib/app-config-store";

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "").trim();

    if (!currentPassword || newPassword.length < 4) {
      return NextResponse.json(
        { error: "Mật khẩu mới cần tối thiểu 4 ký tự." },
        { status: 400 }
      );
    }

    const ok = await verifyConfigAdminPassword(currentPassword);
    if (!ok) {
      return NextResponse.json(
        { error: "Mật khẩu hiện tại không đúng." },
        { status: 400 }
      );
    }

    await updateConfigAdminPassword(newPassword);

    return NextResponse.json({
      success: true,
      message: "Đã cập nhật mật khẩu Admin trong lich_truc_db.",
    });
  } catch (error) {
    console.error("Change password error:", error);
    return NextResponse.json(
      { error: "Không thể đổi mật khẩu lúc này." },
      { status: 500 }
    );
  }
}
