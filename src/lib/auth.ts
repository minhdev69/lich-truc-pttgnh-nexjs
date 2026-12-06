import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const AUTH_COOKIE_NAME = "lich_truc_admin_token";
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 ngày

export interface AdminSession {
  id: string;
  username: string;
  displayName: string;
  role: "admin";
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.JWT_SECRET || "lich-truc-fallback-secret-please-set-env";
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(
  payload: AdminSession
): Promise<string> {
  return new SignJWT({
    id: payload.id,
    username: payload.username,
    displayName: payload.displayName,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<AdminSession | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.id === "string" &&
      typeof payload.username === "string" &&
      payload.role === "admin"
    ) {
      return {
        id: payload.id,
        username: payload.username,
        displayName:
          typeof payload.displayName === "string"
            ? payload.displayName
            : "Quản trị viên",
        role: "admin",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCurrentAdmin(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireAdmin(): Promise<
  { admin: AdminSession; error: null } | { admin: null; error: NextResponse }
> {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return {
      admin: null,
      error: NextResponse.json(
        {
          error:
            "Yêu cầu đăng nhập tài khoản Admin để thực hiện thao tác thêm, sửa, xóa.",
        },
        { status: 401 }
      ),
    };
  }
  return { admin, error: null };
}

export function setAuthCookie(response: NextResponse, token: string): void {
  response.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TOKEN_TTL_SECONDS,
  });
}

export function clearAuthCookie(response: NextResponse): void {
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Xác thực cho các API tự động hóa (Bot cuối tuần / Cron) hoặc Admin đang đăng nhập:
 * - Chấp nhận cookie phiên Admin hiện tại
 * - Hoặc API Key qua header `Authorization: Bearer <BOT_API_KEY>`, `x-api-key: <BOT_API_KEY>`,
 *   hoặc query `?apiKey=<BOT_API_KEY>` (so khớp với BOT_API_KEY hoặc CRON_SECRET trong env).
 */
export async function requireAdminOrBot(
  request: Request
): Promise<
  | { actor: string; via: "admin" | "bot"; error: null }
  | { actor: null; via: null; error: NextResponse }
> {
  const admin = await getCurrentAdmin();
  if (admin) {
    return { actor: admin.username, via: "admin", error: null };
  }

  const configuredKeys = [
    process.env.BOT_API_KEY?.trim(),
    process.env.CRON_SECRET?.trim(),
  ].filter((k): k is string => Boolean(k && k.length > 0));

  const authHeader = request.headers.get("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerKey = (request.headers.get("x-api-key") || "").trim();
  const urlKey = (new URL(request.url).searchParams.get("apiKey") || "").trim();
  const providedKey = bearerToken || headerKey || urlKey;

  if (providedKey) {
    if (configuredKeys.length === 0) {
      return {
        actor: null,
        via: null,
        error: NextResponse.json(
          {
            error:
              "Máy chủ chưa cấu hình BOT_API_KEY (hoặc CRON_SECRET) trong biến môi trường.",
          },
          { status: 503 }
        ),
      };
    }

    const matched = configuredKeys.some((secret) =>
      timingSafeEqualString(providedKey, secret)
    );
    if (matched) {
      return { actor: "bot-auto-rotate", via: "bot", error: null };
    }

    return {
      actor: null,
      via: null,
      error: NextResponse.json(
        { error: "BOT_API_KEY không hợp lệ." },
        { status: 401 }
      ),
    };
  }

  return {
    actor: null,
    via: null,
    error: NextResponse.json(
      {
        error:
          "Yêu cầu đăng nhập Admin hoặc cung cấp BOT_API_KEY qua header Authorization: Bearer <key> / x-api-key.",
      },
      { status: 401 }
    ),
  };
}
