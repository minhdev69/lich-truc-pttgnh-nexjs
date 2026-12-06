"use client";

import { useState } from "react";
import {
  Users,
  Plus,
  Phone,
  Pencil,
  Trash2,
  X,
  Check,
  Search,
  Camera,
  MessageCircle,
  ImageOff,
} from "lucide-react";
import type { StaffMember } from "@/components/types";
import {
  buildZaloHref,
  normalizeTelHref,
  type PersonContactTarget,
} from "@/components/PersonContactModal";

interface StaffPanelProps {
  staffList: StaffMember[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, type?: "success" | "error") => void;
  onOpenContact?: (person: PersonContactTarget) => void;
}

/**
 * Nén và cắt vuông ảnh đại diện 256x256 JPEG ngay trên trình duyệt
 * để lưu nhẹ trong MongoDB (~15–25KB) và tải cực nhanh trên điện thoại.
 */
async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không đọc được file ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File không phải ảnh hợp lệ."));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Trình duyệt không hỗ trợ xử lý ảnh."));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function StaffPanel({
  staffList,
  isAdmin,
  onRefresh,
  onNotify,
  onOpenContact,
}: StaffPanelProps) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"Trực ca" | "Vắng mặt">("Trực ca");
  const [avatar, setAvatar] = useState("");
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editRole, setEditRole] = useState<"Trực ca" | "Vắng mặt">("Trực ca");
  const [editAvatar, setEditAvatar] = useState("");

  const absentCount = staffList.filter(
    (s) => s.isAbsent || s.role === "Vắng mặt"
  ).length;
  const activeCount = staffList.length - absentCount;

  const filtered = staffList.filter((s) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      s.role.toLowerCase().includes(q)
    );
  });

  const handleAvatarFile = async (
    file: File | undefined,
    setter: (val: string) => void
  ) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setter(dataUrl);
    } catch (e) {
      onNotify(
        e instanceof Error ? e.message : "Không thể xử lý ảnh đại diện.",
        "error"
      );
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, role, avatar }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || "Không thể thêm nhân sự.", "error");
        return;
      }
      setName("");
      setPhone("");
      setRole("Trực ca");
      setAvatar("");
      setAdding(false);
      await onRefresh();
      onNotify(`Đã thêm nhân sự "${data.staff.name}".`, "success");
    } catch {
      onNotify("Lỗi kết nối máy chủ.", "error");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (member: StaffMember) => {
    setEditingId(member._id);
    setEditName(member.name);
    setEditPhone(member.phone);
    setEditRole(
      member.isAbsent || member.role === "Vắng mặt" ? "Vắng mặt" : "Trực ca"
    );
    setEditAvatar(member.avatar || "");
  };

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/staff/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          phone: editPhone,
          role: editRole,
          avatar: editAvatar,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || "Không thể cập nhật nhân sự.", "error");
        return;
      }
      setEditingId(null);
      await onRefresh();
      onNotify("Đã cập nhật thông tin & đồng bộ lên lịch trực.", "success");
    } catch {
      onNotify("Lỗi kết nối máy chủ.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (member: StaffMember) => {
    if (!window.confirm(`Xóa "${member.name}" khỏi danh bạ nhân sự?`)) return;
    try {
      const res = await fetch(`/api/staff/${member._id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onNotify(data.error || "Không thể xóa nhân sự.", "error");
        return;
      }
      await onRefresh();
      onNotify(`Đã xóa "${member.name}" khỏi danh bạ.`, "success");
    } catch {
      onNotify("Lỗi kết nối máy chủ.", "error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600 text-white">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Danh bạ nhân sự ({staffList.length})
              <span className="ml-2 text-xs font-semibold text-emerald-700">
                • {activeCount} Trực ca
              </span>
              {absentCount > 0 && (
                <span className="ml-1.5 text-xs font-semibold text-amber-700">
                  • {absentCount} Vắng mặt
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? "Đánh dấu 'Trực ca' hoặc 'Vắng mặt' để tự động áp dụng khi xoay vòng lịch tuần"
                : "Bấm vào nhân sự để xem thông tin, gọi điện thoại hoặc Zalo"}
            </p>
          </div>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm nhân sự..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAdding((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Thêm mới
            </button>
          )}
        </div>
      </div>

      {isAdmin && adding && (
        <form
          onSubmit={handleAdd}
          className="rounded-3xl border border-blue-200 bg-blue-50/40 p-4 shadow-xs"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Thêm nhân sự vào danh bạ
            </h3>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-3">
            {avatar ? (
              <img
                src={avatar}
                alt="Preview"
                className="h-14 w-14 rounded-2xl border border-slate-200 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-slate-400">
                <Camera className="h-5 w-5" />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Camera className="h-3.5 w-3.5 text-blue-600" />
                Chọn ảnh đại diện
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    handleAvatarFile(e.target.files?.[0], setAvatar)
                  }
                />
              </label>
              {avatar && (
                <button
                  type="button"
                  onClick={() => setAvatar("")}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  <ImageOff className="h-3.5 w-3.5" />
                  Xóa ảnh
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="Họ và tên *"
              className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Số điện thoại (dùng cho SĐT & Zalo)"
              className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
            />
            <select
              value={role}
              onChange={(e) =>
                setRole(e.target.value as "Trực ca" | "Vắng mặt")
              }
              className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-500"
            >
              <option value="Trực ca">Trực ca</option>
              <option value="Vắng mặt">Vắng mặt</option>
            </select>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? "Đang lưu..." : "Lưu nhân sự"}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Chưa có nhân sự nào trong danh bạ
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isAdmin
              ? "Nhấn 'Thêm mới' hoặc thêm trực tiếp khi phân công ca trực."
              : "Quản trị viên sẽ cập nhật danh sách nhân sự tại đây."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((member) => {
            const isEditing = editingId === member._id;
            const hasPhone =
              (member.phone || "").replace(/[^\d]/g, "").length >= 7;

            return (
              <div
                key={member._id}
                className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300"
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    {/* Chọn / đổi ảnh đại diện */}
                    <div className="flex items-center gap-3">
                      {editAvatar ? (
                        <img
                          src={editAvatar}
                          alt={editName}
                          className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 object-cover"
                        />
                      ) : (
                        <div
                          style={{
                            backgroundColor: member.color || "#2563eb",
                          }}
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white"
                        >
                          {(editName || member.name).slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                          <Camera className="h-3.5 w-3.5 text-blue-600" />
                          {editAvatar ? "Đổi ảnh" : "Tải ảnh"}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleAvatarFile(
                                e.target.files?.[0],
                                setEditAvatar
                              )
                            }
                          />
                        </label>
                        {editAvatar && (
                          <button
                            type="button"
                            onClick={() => setEditAvatar("")}
                            className="rounded-xl border border-red-200 px-2 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                          >
                            Gỡ ảnh
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Họ và tên"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold outline-none focus:border-blue-500"
                    />
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Số điện thoại (SĐT & Zalo)"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                    <select
                      value={editRole}
                      onChange={(e) =>
                        setEditRole(e.target.value as "Trực ca" | "Vắng mặt")
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500"
                    >
                      <option value="Trực ca">Trực ca</option>
                      <option value="Vắng mặt">Vắng mặt</option>
                    </select>
                    <div className="flex justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveEdit(member._id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Lưu
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenContact?.({
                            personName: member.name,
                            phone: member.phone,
                            role: member.role,
                            avatar: member.avatar,
                            color: member.color,
                          })
                        }
                        className="flex min-w-0 flex-1 items-center gap-3 text-left group"
                      >
                        {member.avatar ? (
                          <img
                            src={member.avatar}
                            alt={member.name}
                            className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 object-cover"
                          />
                        ) : (
                          <div
                            style={{
                              backgroundColor: member.color || "#2563eb",
                            }}
                            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white"
                          >
                            {member.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-sm font-bold text-slate-900 group-hover:text-blue-700">
                              {member.name}
                            </h3>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                member.isAbsent || member.role === "Vắng mặt"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {member.isAbsent || member.role === "Vắng mặt"
                                ? "Vắng mặt"
                                : "Trực ca"}
                            </span>
                          </div>
                          <p className="mt-0.5 tabular-nums text-xs font-medium text-slate-600">
                            {member.phone || "Chưa có SĐT"}
                          </p>
                        </div>
                      </button>

                      {isAdmin && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(member)}
                            className="rounded-xl p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                            title="Sửa SĐT & Ảnh đại diện"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(member)}
                            className="rounded-xl p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Xóa"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {hasPhone && (
                      <div className="grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5">
                        <a
                          href={normalizeTelHref(member.phone)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Gọi SĐT
                        </a>
                        <a
                          href={buildZaloHref(member.phone)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-50 py-1.5 text-xs font-bold text-[#0068FF] transition hover:bg-blue-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Zalo
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
