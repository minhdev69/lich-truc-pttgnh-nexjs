import { NextResponse } from "next/server";
import { createSessionToken, setAuthCookie } from "@/lib/auth";
import { verifyConfigAdminPassword } from "@/lib/app-config-store";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const username =
      String(body.username || "admin")
        .trim()
        .toLowerCase() || "admin";
    const password = String(body.password || "");

    if (!password) {
      return NextResponse.json(
        { error: "Vui lòng nhập mật khẩu Admin." },
        { status: 400 }
      );
    }

    const isValid = await verifyConfigAdminPassword(password);
    if (!isValid) {
      return NextResponse.json(
        { error: "Mật khẩu Admin không chính xác." },
        { status: 401 }
      );
    }

    const session = {
      id: "auth",
      username,
      displayName: "Quản trị viên",
      role: "admin" as const,
    };

    const token = await createSessionToken(session);
    const response = NextResponse.json({
      success: true,
      admin: session,
    });
    setAuthCookie(response, token);
    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      {
        error:
          "Lỗi máy chủ khi đăng nhập. Vui lòng kiểm tra kết nối lich_truc_db.",
      },
      { status: 500 }
    );
  }
}
