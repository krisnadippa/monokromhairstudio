"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  classifyClientError,
  DiagnosticErrorCode,
  generateDiagId,
  reportClientDiagnostic,
  sendHeartbeatPing,
} from "@/lib/diagnostics";
import { isColoringPackage, sortPackagesList } from "@/lib/packages";
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  getOfflineQueue,
  loadOfflineWorkspaceSnapshot,
  saveOfflineWorkspaceSnapshot,
} from "@/lib/offline-queue";

// Types
export type Role = "super_admin" | "branch_admin" | "capster";
export type BranchId = "cabang1" | "cabang2" | "all";

export interface UserSession {
  id: string;
  name: string;
  email: string;
  role: Role;
  branch: BranchId;
  branchName: string;
  capsterId?: string;
  position?: string;
}

export interface PromoCode {
  id: string;
  code: string;
  title: string;
  type: "percentage" | "fixed";
  discountValue: number;
  minOrder: number;
  maxDiscount?: number;
  branchId: "all" | "cabang1" | "cabang2";
  isActive: boolean;
  usedCount: number;
  validUntil: string;
}

export interface BookingItem {
  id: string;
  customerName: string;
  phone: string;
  branchId: "cabang1" | "cabang2";
  branchName: string;
  serviceName: string;
  capsterName: string;
  bookingDate: string;
  bookingTime: string;
  status: "Menunggu" | "Terkonfirmasi" | "Sedang Dilayani" | "Selesai" | "Dibatalkan";
  notes?: string;
  createdAt: string;
  createdAtIso?: string;
}

export interface RegisteredCapster {
  id: string;
  name: string;
  branchId: "cabang1" | "cabang2";
  branchName: string;
  role: string;
  username?: string;
  password?: string;
  nikKtp?: string;
  address?: string;
  phone?: string;
  baseMonthlyPay?: number;
  serviceCommissionRate?: number;
  serviceCommissionType?: "percent" | "fixed";
  productCommissionRate?: number;
  productCommissionType?: "percent" | "fixed";
  treatmentCommissions?: { serviceName: string; type: "percent" | "fixed"; value: number }[];
  photoUrl?: string | null;
}

interface PosCartItem {
  id: string;
  name: string;
  price: number;
  type: "service" | "product";
}

export interface TransactionItem {
  id: string;
  invoiceNo: string;
  branchId: "cabang1" | "cabang2";
  branchName: string;
  customerName: string;
  capsterId?: string;
  capsterName: string;
  items: { id?: string; name: string; price: number; costPrice?: number; quantity: number; type?: "service" | "product" }[];
  totalAmount: number;
  capsterCommission?: number;
  commissionSnapshot?: { treatment?: number; product?: number; overtime?: number; total?: number };
  discountAmount?: number;
  promoCode?: string;
  isOvertime?: boolean;
  paymentMethod: string;
  status: "Lunas" | "Dibatalkan";
  createdAtIso?: string;
  timestamp: string;
}

interface KasbonItem {
  id: string;
  capsterName: string;
  branchId: "cabang1" | "cabang2";
  nominal: number;
  reason: string;
  date: string;
  status: "Menunggu" | "Disetujui" | "Ditolak" | "Lunas";
}

interface StockItem {
  id: string;
  name: string;
  branchId: "cabang1" | "cabang2";
  category: "Produk Styling" | "Perawatan" | "Alat & Consumable";
  stock: number;
  minStock: number;
  unit: string;
  price: number;
  costPrice?: number;
}

export interface AttendanceItem {
  id: string;
  capsterId: string;
  capsterName: string;
  branchId: "cabang1" | "cabang2";
  role: string;
  clockIn: string;
  clockOut: string;
  status: "Tepat Waktu" | "Terlambat" | "Izin" | "Libur";
  date: string;
  photoUrl?: string;
  hasPhoto?: boolean;
  lateMinutes?: number;
}

export interface ExpenseItem {
  id: string;
  branchId: "cabang1" | "cabang2";
  branchName: string;
  category: string;
  description: string;
  amount: number;
  expenseDate: string;
  createdBy: string;
  createdAtIso?: string;
}

export interface PayrollPaymentItem {
  id: string;
  capsterId: string;
  capsterName: string;
  branchId: "cabang1" | "cabang2";
  periodYm: string;
  basePayNet: number;
  commissionTotal: number;
  totalPaid: number;
  paidBy: string;
  paidAtIso?: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();

  // Active Tab State
  const [activeTab, setActiveTab] = useState<
    | "dashboard"
    | "bookings"
    | "commissions"
    | "payroll"
    | "pos"
    | "transactions"
    | "finance"
    | "promos"
    | "attendance"
    | "inventory"
    | "kasbon"
    | "reviews"
    | "capsters"
    | "packages"
    | "customers"
    | "general"
    | "diagnostics"
  >("dashboard");

  const [posErrorState, setPosErrorState] = useState<{
    errorId: string;
    code: DiagnosticErrorCode;
    title: string;
    message: string;
  } | null>(null);
  const [posMountedReady, setPosMountedReady] = useState(false);
  const [diagCopied, setDiagCopied] = useState(false);
  const diagDeviceIdRef = useRef<string>("");

  interface DiagLogRow {
    id: string;
    errorCode: DiagnosticErrorCode;
    message: string;
    stackTrace: string;
    userId: string;
    role: string;
    branchId: string;
    route: string;
    endpoint: string;
    httpStatus: number | null;
    durationMs: number | null;
    browser: string;
    os: string;
    appVersion: string;
    networkStatus: string;
    correlationId: string;
    occurrenceCount: number;
    firstSeenAt: string | null;
    lastSeenAt: string | null;
  }
  interface DiagHeartbeatRow {
    sessionKey: string;
    userId: string;
    role: string;
    branchId: string;
    activeTab: string;
    browser: string;
    os: string;
    networkStatus: string;
    visibilityState: string;
    inferredState: string;
    ageSec: number;
    lastPingAt: string | null;
  }
  const [diagData, setDiagData] = useState<{
    summary: {
      totalToday: number;
      affectedUsers: number;
      lastIncidentAt: string | null;
      byCode: { label: string; count: number }[];
      byBrowserOs: { label: string; count: number }[];
      byRoute: { label: string; count: number }[];
      byBranch: { label: string; count: number }[];
    };
    logs: DiagLogRow[];
    heartbeats: DiagHeartbeatRow[];
  } | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagFilterDate, setDiagFilterDate] = useState("");
  const [diagFilterCode, setDiagFilterCode] = useState("all");
  const [diagFilterBranch, setDiagFilterBranch] = useState("all");
  const [diagFilterBrowser, setDiagFilterBrowser] = useState("");

  // User & Branch State
  const [user, setUser] = useState<UserSession>({
    id: "ADMIN-01",
    name: "Owner",
    email: "superadmin@monokrom.studio",
    role: "super_admin",
    branch: "all",
    branchName: "Semua Cabang (Konsolidasi)",
    position: "Studio Owner & Super Admin",
  });

  const [selectedBranch, setSelectedBranch] = useState<BranchId>("all");
  const [posBranch, setPosBranch] = useState<"cabang1" | "cabang2">("cabang1");
  const activePosBranch: "cabang1" | "cabang2" =
    user.role === "super_admin"
      ? selectedBranch === "cabang2"
        ? "cabang2"
        : selectedBranch === "cabang1"
        ? "cabang1"
        : posBranch
      : user.branch === "cabang2"
      ? "cabang2"
      : "cabang1";
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [bookingViewMode, setBookingViewMode] = useState<"list" | "slots">("list");
  const [posCatalogTab, setPosCatalogTab] = useState<"all" | "service" | "coloring" | "addon" | "product">("all");
  const [isKasbonFormOpen, setIsKasbonFormOpen] = useState(false);
  const [isPayrollPickerOpen, setIsPayrollPickerOpen] = useState(false);
  const [packageBranchFilter, setPackageBranchFilter] = useState<"all" | "cabang1" | "cabang2">("all");
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [editingAttendance, setEditingAttendance] = useState<{
    id: string;
    capsterName: string;
    date: string;
    clockIn: string;
    clockOut: string;
  } | null>(null);
  const [isSavingAttendanceEdit, setIsSavingAttendanceEdit] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const toggleCategory = (cat: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };
  const [toastMessage, setToastMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const formatRibuan = (val: number | string) => {
    const num = Number(String(val ?? "").replace(/\D/g, "") || 0);
    return num === 0 ? "" : num.toLocaleString("id-ID");
  };
  const parseRibuan = (val: string) => Number(val.replace(/\D/g, "") || 0);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [authNetworkError, setAuthNetworkError] = useState(false);

  // Verify HttpOnly session cookie via /api/auth/me
  useEffect(() => {
    let active = true;
    const verifyServerSession = async () => {
      try {
        setAuthNetworkError(false);
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.status === 401 || res.status === 403) {
          localStorage.removeItem("monokrom_admin_user");
          router.replace("/login");
          return;
        }
        if (!res.ok) {
          if (active) setAuthNetworkError(true);
          return;
        }
        const data = await res.json();
        if (!data.ok || !data.user) {
          localStorage.removeItem("monokrom_admin_user");
          router.replace("/login");
          return;
        }
        if (!active) return;
        const serverUser = data.user as UserSession;
        setUser(serverUser);
        setSelectedBranch(serverUser.branch);
        localStorage.setItem("monokrom_admin_user", JSON.stringify(serverUser));
        if (serverUser.name && serverUser.role === "capster") {
          setSelectedCapsterPos(serverUser.name);
          setActiveTab("payroll");
          setKasbonForm((prev) => ({ ...prev, capsterName: serverUser.name }));
          if (serverUser.capsterId) {
            setClockInForm({ capsterId: serverUser.capsterId });
          }
        }
        setIsAuthChecked(true);
      } catch {
        if (!active) return;
        try {
          const cachedRaw = localStorage.getItem("monokrom_admin_user");
          if (cachedRaw) {
            const cachedUser = JSON.parse(cachedRaw) as UserSession;
            if (cachedUser && cachedUser.id && cachedUser.role) {
              setUser(cachedUser);
              setSelectedBranch(cachedUser.branch);
              if (cachedUser.name && cachedUser.role === "capster") {
                setSelectedCapsterPos(cachedUser.name);
                setActiveTab("payroll");
                setKasbonForm((prev) => ({ ...prev, capsterName: cachedUser.name }));
                if (cachedUser.capsterId) {
                  setClockInForm({ capsterId: cachedUser.capsterId });
                }
              }
              setIsAuthChecked(true);
              return;
            }
          }
        } catch {
          // Ignore invalid cache
        }
        setAuthNetworkError(true);
      }
    };
    verifyServerSession();
    return () => {
      active = false;
    };
  }, [router]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore
    }
    localStorage.removeItem("monokrom_admin_user");
    router.push("/login");
  };

  // ==========================================
  // DATA STORE
  // ==========================================

  // POS State
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [selectedCapsterPos, setSelectedCapsterPos] = useState("");
  const [activeBookingIdPos, setActiveBookingIdPos] = useState<string | null>(null);
  const [hasMoreTransactions, setHasMoreTransactions] = useState(false);
  const [nextTransactionsCursor, setNextTransactionsCursor] = useState<{ createdAtIso: string; id: string } | null>(null);
  const [isLoadingMoreTrx, setIsLoadingMoreTrx] = useState(false);
  const [isFinanceLoading, setIsFinanceLoading] = useState(false);
  const [serverFinanceSummary, setServerFinanceSummary] = useState<{
    income: number;
    commission: number;
    cogs: number;
    expense: number;
    payrollBasePaid: number;
    netProfit: number;
    trxCount: number;
  } | null>(null);
  const [serverPayrollCommByCapsterId, setServerPayrollCommByCapsterId] = useState<
    Record<string, { serviceComm: number; productComm: number; treatmentComm: number; totalComm: number }>
  >({});
  const [serverPayrollCommYm, setServerPayrollCommYm] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<"QRIS" | "Tunai" | "Transfer" | "Split">("QRIS");
  const [splitMethod1, setSplitMethod1] = useState<"QRIS" | "Tunai" | "Transfer">("QRIS");
  const [splitMethod2, setSplitMethod2] = useState<"QRIS" | "Tunai" | "Transfer">("Tunai");
  const [splitAmount1, setSplitAmount1] = useState<number>(0);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerList, setCustomerList] = useState<
    {
      id: string;
      name: string;
      phone: string;
      branchId: string;
      stampsCount: number;
      totalSpent: number;
      lastVisitAt: string;
    }[]
  >([]);
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [redeemLoyaltyFree, setRedeemLoyaltyFree] = useState(false);
  const [studioSettings, setStudioSettings] = useState<{
    attendanceStartTime: string;
    attendanceEndTime: string;
    loyaltyTargetCuts: number;
    maxKasbonAmount: number;
    whatsappCabang1: string;
    whatsappCabang2: string;
    monthlyLeaveLimit: number;
    absencePenaltyPerDay: number;
    accumulateLeaveEnabled: boolean;
    latePenaltyPercent: number;
    diagnosticsHeartbeatEnabled: boolean;
    closedDates: string[];
  }>({
    attendanceStartTime: "10:00",
    attendanceEndTime: "21:00",
    loyaltyTargetCuts: 6,
    maxKasbonAmount: 500000,
    whatsappCabang1: "",
    whatsappCabang2: "",
    monthlyLeaveLimit: 4,
    absencePenaltyPerDay: 50000,
    accumulateLeaveEnabled: true,
    latePenaltyPercent: 25,
    diagnosticsHeartbeatEnabled: false,
    closedDates: [],
  });
  const [newClosedDateInput, setNewClosedDateInput] = useState("");
  const [lastSavedStudioSettings, setLastSavedStudioSettings] = useState(studioSettings);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const handleSaveStudioSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(studioSettings),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan pengaturan.", "error");
        return;
      }
      const changedParts: string[] = [];
      if (
        studioSettings.attendanceStartTime !== lastSavedStudioSettings.attendanceStartTime ||
        studioSettings.attendanceEndTime !== lastSavedStudioSettings.attendanceEndTime
      ) {
        changedParts.push("Jadwal Absen");
      }
      if (studioSettings.loyaltyTargetCuts !== lastSavedStudioSettings.loyaltyTargetCuts) {
        changedParts.push("Target Loyalty");
      }
      if (studioSettings.maxKasbonAmount !== lastSavedStudioSettings.maxKasbonAmount) {
        changedParts.push("Maksimal Kasbon");
      }
      if (
        studioSettings.whatsappCabang1 !== lastSavedStudioSettings.whatsappCabang1 ||
        studioSettings.whatsappCabang2 !== lastSavedStudioSettings.whatsappCabang2
      ) {
        changedParts.push("WhatsApp Cabang");
      }
      if (
        studioSettings.monthlyLeaveLimit !== lastSavedStudioSettings.monthlyLeaveLimit ||
        studioSettings.absencePenaltyPerDay !== lastSavedStudioSettings.absencePenaltyPerDay ||
        studioSettings.accumulateLeaveEnabled !== lastSavedStudioSettings.accumulateLeaveEnabled ||
        studioSettings.latePenaltyPercent !== lastSavedStudioSettings.latePenaltyPercent
      ) {
        changedParts.push("Jatah Libur & Potongan");
      }
      if (
        JSON.stringify(studioSettings.closedDates || []) !==
        JSON.stringify(lastSavedStudioSettings.closedDates || [])
      ) {
        changedParts.push("Hari Libur Studio");
      }

      const nextSaved = data.settings || studioSettings;
      setStudioSettings(nextSaved);
      setLastSavedStudioSettings(nextSaved);

      if (changedParts.length === 1) {
        showToast(`${changedParts[0]} berhasil disimpan ke database!`);
      } else if (changedParts.length > 1) {
        showToast(`Pengaturan (${changedParts.join(", ")}) berhasil disimpan ke database!`);
      } else {
        showToast("Pengaturan General berhasil disimpan ke database!");
      }
      refreshWorkspaceFromDb();
    } catch {
      showToast("Koneksi gagal saat menyimpan pengaturan.", "error");
    } finally {
      setIsSavingSettings(false);
    }
  };
  const [posSuccessMsg, setPosSuccessMsg] = useState("");

  const POS_ITEMS: PosCartItem[] = [
    { id: "s1", name: "Signature Haircut & Style", price: 70000, type: "service" },
    { id: "s2", name: "Beard Sculpting & Trim", price: 45000, type: "service" },
    { id: "s3", name: "The Monokrom Full Treatment", price: 110000, type: "service" },
    { id: "s4", name: "Editorial Hair Coloring", price: 180000, type: "service" },
    { id: "s5", name: "Hair Spa & Scalp Detox", price: 65000, type: "service" },
    { id: "s6", name: "Junior Haircut (Kids)", price: 50000, type: "service" },
    { id: "p1", name: "Monokrom Matte Clay Pomade 100g", price: 85000, type: "product" },
    { id: "p2", name: "Monokrom Styling Hair Powder 20g", price: 65000, type: "product" },
    { id: "p3", name: "Premium Scalp Tonic Refresh 150ml", price: 75000, type: "product" },
  ];

  const addToCart = (item: PosCartItem) => {
    if (checkoutLockRef.current || isCheckingOut) return;
    setCart((prev) => [...prev, item]);
  };

  const removeFromCart = (index: number) => {
    if (checkoutLockRef.current || isCheckingOut) return;
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const totalCart = cart.reduce((sum, item) => sum + item.price, 0);

  // Promo Code State
  const [promoList, setPromoList] = useState<PromoCode[]>([]);

  useEffect(() => {
    try {
      const savedPromos = localStorage.getItem("monokrom_promo_codes");
      if (savedPromos) {
        const parsed = JSON.parse(savedPromos);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPromoList(parsed);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("monokrom_promo_codes", JSON.stringify(promoList));
    } catch (e) {
      console.error(e);
    }
  }, [promoList]);

  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<{
    type: "success" | "error" | null;
    text: string;
  }>({ type: null, text: "" });

  const [isAddPromoModalOpen, setIsAddPromoModalOpen] = useState(false);
  const [newPromoForm, setNewPromoForm] = useState({
    code: "",
    title: "",
    type: "percentage" as "percentage" | "fixed",
    discountValue: 10,
    minOrder: 50000,
    maxDiscount: 0,
    branchId: "all" as "all" | "cabang1" | "cabang2",
    validUntil: "31 Des 2026",
  });

  // Hitung diskon promo
  let promoDiscountAmount = 0;
  if (appliedPromo) {
    if (appliedPromo.type === "percentage") {
      const calculated = (totalCart * appliedPromo.discountValue) / 100;
      promoDiscountAmount = appliedPromo.maxDiscount
        ? Math.min(calculated, appliedPromo.maxDiscount)
        : calculated;
    } else {
      promoDiscountAmount = Math.min(appliedPromo.discountValue, totalCart);
    }
  }

  const cleanPosPhone = (customerPhone || "").replace(/\D/g, "");
  const matchedLoyaltyCustomer =
    cleanPosPhone.length >= 6
      ? customerList.find((c) => (c.phone || "").replace(/\D/g, "") === cleanPosPhone) || null
      : null;
  const loyaltyTarget = Math.max(1, studioSettings.loyaltyTargetCuts || 6);
  const loyaltyEligible = Boolean(matchedLoyaltyCustomer && matchedLoyaltyCustomer.stampsCount >= loyaltyTarget);
  const hasRegularHaircutInCart = cart.some(
    (i) => i.type === "service" && (i.name || "").trim().toLowerCase() === "haircut"
  );
  const firstServiceInCart = cart.find((i) => i.type === "service") || cart[0];
  const loyaltyDiscountAmount =
    loyaltyEligible && redeemLoyaltyFree && firstServiceInCart
      ? Math.min(firstServiceInCart.price, Math.max(0, totalCart - promoDiscountAmount))
      : 0;

  const finalTotalCart = Math.max(0, totalCart - promoDiscountAmount - loyaltyDiscountAmount);

  const applyPromoByCode = (rawCode: string) => {
    setPromoFeedback({ type: null, text: "" });
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) {
      setPromoFeedback({ type: "error", text: "Ketik kode voucher promo terlebih dahulu!" });
      return;
    }

    const found = promoList.find((p) => p.code.toUpperCase() === cleanCode);
    if (!found) {
      setPromoFeedback({
        type: "error",
        text: `Kode promo "${cleanCode}" tidak valid atau tidak terdaftar.`,
      });
      return;
    }
    if (!found.isActive) {
      setPromoFeedback({
        type: "error",
        text: `Kode promo "${cleanCode}" sedang dinonaktifkan.`,
      });
      return;
    }
    const currentBranchContext = activePosBranch;
    if (
      found.branchId !== "all" &&
      found.branchId !== currentBranchContext
    ) {
      setPromoFeedback({
        type: "error",
        text: `Kode voucher ini hanya berlaku di ${
          found.branchId === "cabang1" ? "Studio 1 Syeh Quro" : "Studio 2 Telukjambe"
        }.`,
      });
      return;
    }
    if (totalCart < found.minOrder) {
      setPromoFeedback({
        type: "error",
        text: `Minimal transaksi untuk voucher ini adalah Rp ${found.minOrder.toLocaleString("id-ID")}.`,
      });
      return;
    }

    setPromoCodeInput(found.code);
    setAppliedPromo(found);
    setPromoFeedback({
      type: "success",
      text: `Voucher "${found.code}" berhasil diterapkan! Potongan: ${
        found.type === "percentage"
          ? `${found.discountValue}%`
          : `Rp ${found.discountValue.toLocaleString("id-ID")}`
      }`,
    });
  };

  const handleApplyPromo = () => {
    applyPromoByCode(promoCodeInput);
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoCodeInput("");
    setPromoFeedback({ type: null, text: "" });
  };

  const handleCreatePromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPromoForm.code || !newPromoForm.title) {
      showToast("Lengkapi kode promo dan judul promo!", "error");
      return;
    }
    const codeClean = newPromoForm.code.trim().toUpperCase().replace(/\s+/g, "");
    if (promoList.some((p) => p.code.toUpperCase() === codeClean)) {
      showToast(`Kode promo "${codeClean}" sudah pernah dibuat!`, "error");
      return;
    }

    const newP: PromoCode = {
      id: `PR-${Date.now().toString().slice(-4)}`,
      code: codeClean,
      title: newPromoForm.title,
      type: newPromoForm.type,
      discountValue: Number(newPromoForm.discountValue) || 10,
      minOrder: Number(newPromoForm.minOrder) || 0,
      maxDiscount:
        newPromoForm.type === "percentage" && Number(newPromoForm.maxDiscount) > 0
          ? Number(newPromoForm.maxDiscount)
          : undefined,
      branchId: newPromoForm.branchId,
      isActive: true,
      usedCount: 0,
      validUntil: newPromoForm.validUntil || "31 Des 2026",
    };

    setPromoList([newP, ...promoList]);
    fetch("/api/promos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newP),
    }).catch(() => {});
    setIsAddPromoModalOpen(false);
    setNewPromoForm({
      code: "",
      title: "",
      type: "percentage",
      discountValue: 10,
      minOrder: 50000,
      maxDiscount: 0,
      branchId: "all",
      validUntil: "31 Des 2026",
    });
    showToast(`Kode promo "${codeClean}" berhasil diterbitkan dan siap digunakan di kasir POS!`);
  };

  const handleTogglePromoStatus = (id: string) => {
    setPromoList((prev) =>
      prev.map((p) => (p.id === id ? { ...p, isActive: !p.isActive } : p))
    );
    fetch("/api/promos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
  };

  const handleDeletePromo = (id: string) => {
    setConfirmModal({
      title: "Hapus Kode Promo",
      message: "Apakah Anda yakin ingin menghapus kode promo ini secara permanen?",
      onConfirm: () => {
        fetch(`/api/promos?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
        setPromoList((prev) => prev.filter((p) => p.id !== id));
        setConfirmModal(null);
        showToast("Kode promo berhasil dihapus.");
      },
    });
  };

  // State for Capster Personal View
  const [capsterBookingViewMode, setCapsterBookingViewMode] = useState<"my" | "all">("my");
  const [selectedPayrollSlip, setSelectedPayrollSlip] = useState<any | null>(null);
  const [isPayrollRecapOpen, setIsPayrollRecapOpen] = useState(false);

  // Transaction State
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [expenseList, setExpenseList] = useState<ExpenseItem[]>([]);
  const [isAddExpenseModalOpen, setIsAddExpenseModalOpen] = useState(false);
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [expenseForm, setExpenseForm] = useState<{
    branchId: "cabang1" | "cabang2";
    category: string;
    description: string;
    amount: number;
    expenseDate: string;
  }>({
    branchId: "cabang1",
    category: "Perlengkapan Studio",
    description: "",
    amount: 0,
    expenseDate: "",
  });
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const checkoutLockRef = useRef(false);
  const [pendingCheckoutInvoiceNo, setPendingCheckoutInvoiceNo] = useState<string | null>(null);
  const pendingCheckoutInvoiceRef = useRef<string | null>(null);

  const [selectedReceipt, setSelectedReceipt] = useState<TransactionItem | null>(null);
  const [trxSearchQuery, setTrxSearchQuery] = useState("");
  const [trxPaymentFilter, setTrxPaymentFilter] = useState<string>("all");
  const [trxDateFilterMode, setTrxDateFilterMode] = useState<"today" | "yesterday" | "7days" | "all" | "custom">("today");
  const [trxSelectedDate, setTrxSelectedDate] = useState<string>("");
  const [attDateFilterMode, setAttDateFilterMode] = useState<"today" | "yesterday" | "7days" | "all" | "custom">("today");
  const [attSelectedDate, setAttSelectedDate] = useState<string>("");

  // Finance Report Period Filter State
  const [financePeriodMode, setFinancePeriodMode] = useState<"daily" | "weekly" | "monthly">("monthly");
  const [financeSelectedDate, setFinanceSelectedDate] = useState<string>("2026-12-03");
  const [financeSelectedMonth, setFinanceSelectedMonth] = useState<number>(12);
  const [financeSelectedYear, setFinanceSelectedYear] = useState<number>(2026);
  const [payrollSelectedMonth, setPayrollSelectedMonth] = useState<number>(12);
  const [payrollSelectedYear, setPayrollSelectedYear] = useState<number>(2026);
  const [payrollPayments, setPayrollPayments] = useState<PayrollPaymentItem[]>([]);
  const [isPayingCapsterId, setIsPayingCapsterId] = useState<string | null>(null);

  useEffect(() => {
    const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const y = wibNow.getUTCFullYear();
    const m = String(wibNow.getUTCMonth() + 1).padStart(2, "0");
    const d = String(wibNow.getUTCDate()).padStart(2, "0");
    const todayStr = `${y}-${m}-${d}`;
    setFinanceSelectedDate(todayStr);
    setFinanceSelectedMonth(wibNow.getUTCMonth() + 1);
    setFinanceSelectedYear(y);
    setPayrollSelectedMonth(wibNow.getUTCMonth() + 1);
    setPayrollSelectedYear(y);
    setTrxSelectedDate((prev) => prev || todayStr);
    setAttSelectedDate((prev) => prev || todayStr);
    setExpenseForm((prev) => ({ ...prev, expenseDate: prev.expenseDate || todayStr }));
  }, []);

  useEffect(() => {
    if (cart.length === 0) {
      pendingCheckoutInvoiceRef.current = null;
      setPendingCheckoutInvoiceNo(null);
    }
  }, [cart.length]);

  const processTransaction = async () => {
    if (checkoutLockRef.current || isCheckingOut) {
      return;
    }
    if (cart.length === 0) {
      showToast("Pilih minimal 1 layanan atau produk!", "error");
      return;
    }
    checkoutLockRef.current = true;
    setIsCheckingOut(true);

    const trxStartedAt = Date.now();
    const trxController = new AbortController();
    const trxTimeout = setTimeout(() => trxController.abort(), 30000);
    let offlineTrxPayload: Record<string, unknown> | null = null;
    let offlineNewTrx: TransactionItem | null = null;

    try {
      const receiptNo =
        pendingCheckoutInvoiceRef.current ||
        pendingCheckoutInvoiceNo ||
        `INV-${Date.now().toString().slice(-6)}`;
      if (!pendingCheckoutInvoiceRef.current) {
        pendingCheckoutInvoiceRef.current = receiptNo;
        setPendingCheckoutInvoiceNo(receiptNo);
      }

      const branchForTrx: "cabang1" | "cabang2" = activePosBranch;

      const branchNameForTrx =
        branchForTrx === "cabang1"
          ? "Studio 1 — Syeh Quro"
          : "Studio 2 — Telukjambe";

      const now = new Date();
      const wibNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
      const currentHour = wibNow.getUTCHours();
      const currentMin = wibNow.getUTCMinutes();
      const currentTotalMin = currentHour * 60 + currentMin;
      const [startH, startM] = studioSettings.attendanceStartTime.split(":").map(Number);
      const [endH, endM] = studioSettings.attendanceEndTime.split(":").map(Number);
      const startTotalMin = (startH || 10) * 60 + (startM || 0);
      const endTotalMin = (endH || 21) * 60 + (endM || 0);
      const isOvertime = currentTotalMin < startTotalMin || currentTotalMin >= endTotalMin;
      const timeStr =
        now.toLocaleString("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }) + " WIB";

      const discount = promoDiscountAmount + loyaltyDiscountAmount;
      const finalAmount = finalTotalCart;
      const splitAmount2 = Math.max(0, finalAmount - splitAmount1);
      const isUsingSplit = paymentMethod === "Split" && finalAmount > 0;
      if (isUsingSplit) {
        if (splitMethod1 === splitMethod2) {
          showToast("Pilih 2 metode pembayaran yang berbeda untuk Split Payment!", "error");
          return;
        }
        if (splitAmount1 <= 0 || splitAmount2 <= 0) {
          showToast("Nominal Pembayaran 1 dan Pembayaran 2 harus lebih dari Rp 0!", "error");
          return;
        }
      }
      const paymentLabelForClient = isUsingSplit
        ? `Split (${splitMethod1} Rp ${splitAmount1.toLocaleString("id-ID")} + ${splitMethod2} Rp ${splitAmount2.toLocaleString("id-ID")})`
        : paymentMethod === "Split"
        ? "QRIS"
        : paymentMethod;

      const groupedItems = Object.values(
        cart.reduce((acc, item) => {
          if (!acc[item.id]) {
            acc[item.id] = { id: item.id, name: item.name, price: item.price, quantity: 0 };
          }
          acc[item.id].quantity += 1;
          return acc;
        }, {} as Record<string, { id: string; name: string; price: number; quantity: number }>)
      );

      const matchedPosCapster = registeredCapsters.find(
        (c) =>
          c.branchId === branchForTrx &&
          c.name.trim().toLowerCase() === (selectedCapsterPos || "").trim().toLowerCase()
      );
      const newTrx: TransactionItem = {
        id: receiptNo,
        invoiceNo: receiptNo,
        branchId: branchForTrx,
        branchName: branchNameForTrx,
        customerName: customerName.trim() || "Pelanggan Studio",
        capsterId: matchedPosCapster?.id,
        capsterName: matchedPosCapster?.name || selectedCapsterPos || "Capster Studio",
        items: groupedItems,
        totalAmount: finalAmount,
        discountAmount: discount > 0 ? discount : undefined,
        promoCode: appliedPromo
          ? appliedPromo.code
          : loyaltyDiscountAmount > 0
          ? "LOYALTY-6X-GRATIS"
          : undefined,
        isOvertime,
        paymentMethod: paymentLabelForClient,
        status: "Lunas",
        createdAtIso: new Date().toISOString(),
        timestamp: timeStr,
      };

      const trxPayload = {
        ...newTrx,
        paymentMethod: isUsingSplit ? "Split" : paymentLabelForClient,
        ...(isUsingSplit
          ? {
              splitPayments: [
                { method: splitMethod1, amount: splitAmount1 },
                { method: splitMethod2, amount: splitAmount2 },
              ],
            }
          : {}),
        customerPhone: customerPhone.trim(),
        redeemLoyaltyFree: loyaltyEligible && redeemLoyaltyFree,
        ...(activeBookingIdPos ? { bookingId: activeBookingIdPos } : {}),
      };
      offlineTrxPayload = trxPayload;
      offlineNewTrx = newTrx;

      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: trxController.signal,
        body: JSON.stringify(trxPayload),
      });
      const resData = await res.json().catch(() => ({}));

      if (res.status === 409) {
        // Verify via /api/workspace whether this 409 means the invoice was already committed (e.g. post-timeout retry)
        try {
          const verifyRes = await fetch("/api/workspace", { cache: "no-store" });
          const verifyJson = await verifyRes.json().catch(() => ({}));
          if (verifyRes.ok && verifyJson.ok && Array.isArray(verifyJson.transactions)) {
            setTransactions(verifyJson.transactions);
            const existingTrx = (verifyJson.transactions as TransactionItem[]).find(
              (t) => t.invoiceNo === receiptNo || t.id === receiptNo
            );
            if (existingTrx) {
              if (Array.isArray(verifyJson.bookings)) {
                setBookings(verifyJson.bookings);
              }
              setActiveBookingIdPos(null);
              setSelectedReceipt(existingTrx);
              pendingCheckoutInvoiceRef.current = null;
              setPendingCheckoutInvoiceNo(null);
              setCart([]);
              setCustomerName("");
              setCustomerPhone("");
              setRedeemLoyaltyFree(false);
              setSplitAmount1(0);
              setAppliedPromo(null);
              setPromoCodeInput("");
              setPromoFeedback({ type: null, text: "" });
              showToast(`Transaksi [${receiptNo}] sudah tercatat sebelumnya di server.`, "success");
              return;
            }
          }
        } catch {
          // Fall through to error message
        }
        showToast(resData.error || "Konflik transaksi (409). Periksa Riwayat Transaksi sebelum mengulang.", "error");
        return;
      }

      if (!res.ok) {
        if ((res.status === 401 || res.status === 403) && resData.error === "Unauthorized") {
          showToast("Sesi login habis atau tidak valid. Silakan login ulang...", "error");
          setTimeout(() => {
            localStorage.removeItem("monokrom_admin_user");
            router.replace("/login");
          }, 1200);
          return;
        }
        if (res.status >= 500) {
          reportClientDiagnostic({
            errorCode: "POS-API-001",
            message: resData.error || "Server error saat menyimpan transaksi POS.",
            route: "/admin",
            endpoint: "/api/transactions",
            httpStatus: res.status,
            durationMs: Date.now() - trxStartedAt,
          });
        }
        showToast(resData.error || "Gagal menyimpan transaksi.", "error");
        return;
      }

      const verifiedTrx: TransactionItem = {
        ...newTrx,
        id: resData.id || newTrx.id,
        invoiceNo: resData.invoiceNo || newTrx.invoiceNo,
        capsterId: resData.capsterId || newTrx.capsterId,
        capsterName: resData.capsterName || newTrx.capsterName,
        capsterCommission: typeof resData.capsterCommission === "number" ? resData.capsterCommission : undefined,
        commissionSnapshot: resData.commissionSnapshot || undefined,
        totalAmount: typeof resData.totalAmount === "number" ? resData.totalAmount : finalAmount,
        discountAmount: typeof resData.discountAmount === "number" && resData.discountAmount > 0 ? resData.discountAmount : undefined,
        promoCode: resData.promoCode || newTrx.promoCode,
        paymentMethod: resData.paymentMethod || newTrx.paymentMethod,
        items: Array.isArray(resData.items) ? resData.items : groupedItems,
      };

      setTransactions((prev) => [verifiedTrx, ...prev]);
      setSelectedReceipt(verifiedTrx);
      if (typeof resData.completedBookingId === "string" && resData.completedBookingId.trim().length > 0) {
        const completedBkgId = resData.completedBookingId;
        setBookings((prev) =>
          prev.map((b) => (b.id === completedBkgId ? { ...b, status: "Selesai" } : b))
        );
      }
      setActiveBookingIdPos(null);
      if (appliedPromo) {
        setPromoList((prev) =>
          prev.map((p) => (p.id === appliedPromo.id ? { ...p, usedCount: p.usedCount + 1 } : p))
        );
      }
      refreshWorkspaceFromDb();

      setPosSuccessMsg(
        `Transaksi Berhasil! [${verifiedTrx.invoiceNo}] Total: Rp ${verifiedTrx.totalAmount.toLocaleString("id-ID")} (${verifiedTrx.paymentMethod})${
          appliedPromo ? ` - Diskon Voucher ${appliedPromo.code}: Rp ${(verifiedTrx.discountAmount || 0).toLocaleString("id-ID")}` : ""
        }${loyaltyDiscountAmount > 0 ? " (Klaim Gratis Cukur Loyalty - Cap Reset ke 0)" : ""}`
      );
      pendingCheckoutInvoiceRef.current = null;
      setPendingCheckoutInvoiceNo(null);
      setCart([]);
      setCustomerName("");
      setCustomerPhone("");
      setRedeemLoyaltyFree(false);
      setSplitAmount1(0);
      setAppliedPromo(null);
      setPromoCodeInput("");
      setPromoFeedback({ type: null, text: "" });
      setTimeout(() => setPosSuccessMsg(""), 6000);
    } catch (err) {
      const errObj = err instanceof Error ? err : new Error("Checkout connection error");
      const isTimeout = errObj.name === "AbortError";
      const isOfflineNetwork =
        typeof navigator !== "undefined" && (!navigator.onLine || (!isTimeout && err instanceof TypeError));
      if (isOfflineNetwork && offlineTrxPayload && offlineNewTrx) {
        enqueueOfflineAction({
          url: "/api/transactions",
          method: "POST",
          body: offlineTrxPayload,
          label: `Transaksi POS ${offlineNewTrx.invoiceNo}`,
        });
        setOfflineQueueCount(getOfflineQueue().length);
        setTransactions((prev) => [offlineNewTrx!, ...prev]);
        setSelectedReceipt(offlineNewTrx);
        if (activeBookingIdPos) {
          const bId = activeBookingIdPos;
          setBookings((prev) => prev.map((b) => (b.id === bId ? { ...b, status: "Selesai" } : b)));
        }
        setActiveBookingIdPos(null);
        pendingCheckoutInvoiceRef.current = null;
        setPendingCheckoutInvoiceNo(null);
        setCart([]);
        setCustomerName("");
        setCustomerPhone("");
        setRedeemLoyaltyFree(false);
        setSplitAmount1(0);
        setAppliedPromo(null);
        setPromoCodeInput("");
        setPromoFeedback({ type: null, text: "" });
        setPosSuccessMsg(`Mode Offline: Transaksi [${offlineNewTrx.invoiceNo}] disimpan di perangkat & akan otomatis dikirim saat internet tersambung.`);
        showToast(`Mode Offline: Transaksi [${offlineNewTrx.invoiceNo}] masuk antrean sinkronisasi.`, "success");
        return;
      }
      reportClientDiagnostic({
        errorCode: classifyClientError({ message: errObj.message, name: errObj.name, isTimeout }),
        message: isTimeout ? "Checkout request timeout (>30s)." : errObj.message,
        route: "/admin",
        endpoint: "/api/transactions",
        durationMs: Date.now() - trxStartedAt,
      });
      showToast(
        isTimeout
          ? "Waktu koneksi habis saat checkout. Periksa menu Riwayat Transaksi terlebih dahulu sebelum mengulang agar tidak terjadi transaksi ganda."
          : "Koneksi gagal saat checkout. Cek Riwayat Transaksi terlebih dahulu sebelum mencoba ulang.",
        "error"
      );
    } finally {
      clearTimeout(trxTimeout);
      checkoutLockRef.current = false;
      setIsCheckingOut(false);
    }
  };

  // Penilaian & Rating Capster State
  interface CapsterReviewItem {
    id: string;
    capsterId: string;
    capsterName: string;
    branchId: "cabang1" | "cabang2";
    customerName: string;
    rating: number; // 1-5
    date: string;
    serviceName: string;
    comment: string;
    tags: string[];
  }

  const [reviewList, setReviewList] = useState<CapsterReviewItem[]>([]);

  useEffect(() => {
    try {
      const savedReviews = localStorage.getItem("monokrom_capster_reviews");
      if (savedReviews) {
        const parsed = JSON.parse(savedReviews);
        if (Array.isArray(parsed)) setReviewList(parsed);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);


  // Kasbon State
  const [kasbonList, setKasbonList] = useState<KasbonItem[]>([]);
  const [isNotifOpen, setIsNotifOpen] = useState(false);

  const [kasbonForm, setKasbonForm] = useState({
    capsterName: user.role === "capster" ? user.name.split(" (")[0] : "",
    nominal: "",
    reason: "",
  });

  const handleApplyKasbon = async (e: React.FormEvent) => {
    e.preventDefault();
    const nominalVal = parseInt(kasbonForm.nominal.replace(/\D/g, "") || "0");
    if (!nominalVal || !kasbonForm.reason.trim()) {
      showToast("Lengkapi nominal dan alasan kasbon!", "error");
      return;
    }
    const targetName = user.role === "capster" ? user.name : kasbonForm.capsterName;
    const activeTotal = kasbonList
      .filter(
        (k) =>
          k.capsterName.toLowerCase() === targetName.toLowerCase() &&
          (k.status === "Menunggu" || k.status === "Disetujui")
      )
      .reduce((sum, k) => sum + k.nominal, 0);
    const maxLimit = studioSettings.maxKasbonAmount || 0;
    if (maxLimit > 0 && activeTotal + nominalVal > maxLimit) {
      const remaining = Math.max(0, maxLimit - activeTotal);
      showToast(
        `Pengajuan ditolak! Batas maksimal kasbon Rp ${maxLimit.toLocaleString("id-ID")} (Sisa limit: Rp ${remaining.toLocaleString("id-ID")}).`,
        "error"
      );
      return;
    }

    const branchToApply = selectedBranch === "all" ? "cabang1" : selectedBranch;
    const newKasbon: KasbonItem = {
      id: `KB-${Date.now().toString().slice(-4)}`,
      capsterName: targetName,
      branchId: branchToApply as "cabang1" | "cabang2",
      nominal: nominalVal,
      reason: kasbonForm.reason.trim(),
      date: "Hari Ini",
      status: "Menunggu",
    };
    try {
      const res = await fetch("/api/kasbon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newKasbon),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal mengajukan kasbon.", "error");
        return;
      }
      setKasbonList([newKasbon, ...kasbonList]);
      setKasbonForm({ ...kasbonForm, nominal: "", reason: "" });
      showToast("Pengajuan kasbon berhasil dikirim! Menunggu konfirmasi Super Admin.");
    } catch {
      showToast("Koneksi gagal saat mengajukan kasbon.", "error");
    }
  };

  const handleUpdateKasbonStatus = (id: string, status: "Disetujui" | "Ditolak") => {
    setKasbonList((prev) =>
      prev.map((k) => (k.id === id ? { ...k, status } : k))
    );
    fetch("/api/kasbon", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    }).catch(() => {});
  };

  // Inventory State
  const [stockList, setStockList] = useState<StockItem[]>([]);
  const [isAddStockOpen, setIsAddStockOpen] = useState(false);
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [newStockForm, setNewStockForm] = useState({
    name: "",
    category: "Produk Styling",
    stock: 10,
    minStock: 3,
    unit: "Pcs",
    price: 65000,
    costPrice: 0,
    branchId: "cabang1" as "cabang1" | "cabang2",
  });

  useEffect(() => {
    try {
      const savedStock = localStorage.getItem("monokrom_stock_list");
      if (savedStock) {
        const parsed = JSON.parse(savedStock);
        if (Array.isArray(parsed)) setStockList(parsed);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const openEditStock = (stk: StockItem) => {
    setEditingStockId(stk.id);
    setNewStockForm({
      name: stk.name,
      category: stk.category,
      stock: stk.stock,
      minStock: stk.minStock,
      unit: stk.unit,
      price: stk.price,
      costPrice: Number(stk.costPrice) || 0,
      branchId: stk.branchId,
    });
    setIsAddStockOpen(true);
  };

  const handleCreateStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStockForm.name.trim()) {
      showToast("Harap isi nama barang/produk!", "error");
      return;
    }
    const targetBranch =
      user.role === "branch_admin"
        ? (user.branch as "cabang1" | "cabang2")
        : newStockForm.branchId;

    if (editingStockId) {
      const updated = stockList.map((s) =>
        s.id === editingStockId
          ? {
              ...s,
              name: newStockForm.name.trim(),
              branchId: targetBranch,
              category: newStockForm.category as "Produk Styling" | "Perawatan" | "Alat & Consumable",
              stock: Number(newStockForm.stock) || 0,
              minStock: Number(newStockForm.minStock) || 3,
              unit: newStockForm.unit || "Pcs",
              price: Number(newStockForm.price) || 0,
              costPrice: Number(newStockForm.costPrice) || 0,
            }
          : s
      );
      setStockList(updated);
      const editedStock = updated.find((s) => s.id === editingStockId);
      if (editedStock) {
        fetch("/api/inventory", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(editedStock),
        }).catch(() => {});
      }
      setEditingStockId(null);
      setIsAddStockOpen(false);
      showToast("Data barang berhasil diperbarui!");
      return;
    }

    const newItem: StockItem = {
      id: `ST-${Date.now().toString().slice(-4)}`,
      name: newStockForm.name.trim(),
      branchId: targetBranch,
      category: newStockForm.category as "Produk Styling" | "Perawatan" | "Alat & Consumable",
      stock: Number(newStockForm.stock) || 0,
      minStock: Number(newStockForm.minStock) || 3,
      unit: newStockForm.unit || "Pcs",
      price: Number(newStockForm.price) || 0,
      costPrice: Number(newStockForm.costPrice) || 0,
    };
    const updated = [newItem, ...stockList];
    setStockList(updated);
    fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newItem),
    }).catch(() => {});
    setIsAddStockOpen(false);
    setNewStockForm({
      name: "",
      category: "Produk Styling",
      stock: 10,
      minStock: 3,
      unit: "Pcs",
      price: 65000,
      costPrice: 0,
      branchId: "cabang1",
    });
    showToast("Barang baru berhasil ditambahkan dan tampil di POS!");
  };

  const handleDeleteStock = (id: string) => {
    setConfirmModal({
      title: "Hapus Barang Stok",
      message: "Apakah Anda yakin ingin menghapus barang ini dari daftar stok? Tindakan ini tidak dapat dibatalkan.",
      onConfirm: () => {
        fetch(`/api/inventory?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
        setStockList((prev) => prev.filter((s) => s.id !== id));
        setConfirmModal(null);
        showToast("Barang berhasil dihapus dari stok.");
      },
    });
  };

  // Manajemen Paket Layanan
  interface PackageItem {
    id: string;
    name: string;
    desc: string;
    duration: string;
    price: number;
    branchId?: "all" | "cabang1" | "cabang2";
  }

  const [packageList, setPackageList] = useState<PackageItem[]>([
  {
    "id": "PKG-01",
    "name": "Haircut",
    "desc": "Potongan rambut presisi dengan konsultasi gaya.",
    "duration": "45 Min",
    "price": 65000
  },
  {
    "id": "PKG-02",
    "name": "Premium Haircut",
    "desc": "Haircut + cuci rambut + pijat relaksasi + styling premium.",
    "duration": "60 Min",
    "price": 110000
  },
  {
    "id": "PKG-03",
    "name": "Junior Haircut",
    "desc": "Potongan rambut rapi khusus anak-anak.",
    "duration": "30 Min",
    "price": 75000
  },
  {
    "id": "PKG-04",
    "name": "Beard Trim",
    "desc": "Perapian kumis & jenggot detail dengan razor.",
    "duration": "20 Min",
    "price": 20000
  },
  {
    "id": "PKG-05",
    "name": "Hair Wash",
    "desc": "Cuci rambut bersih & segar dengan sampo studio.",
    "duration": "15 Min",
    "price": 20000
  },
  {
    "id": "PKG-06",
    "name": "Black Coloring",
    "desc": "Pewarnaan rambut hitam natural merata.",
    "duration": "45 Min",
    "price": 80000
  },
  {
    "id": "PKG-07",
    "name": "Hair Coloring (Starts From)",
    "desc": "Pewarnaan rambut fashion/editorial (mulai dari Rp 350k).",
    "duration": "90 Min",
    "price": 350000
  },
  {
    "id": "PKG-08",
    "name": "Highlights (Starts From)",
    "desc": "Pewarnaan highlight dimensi rambut (mulai dari Rp 250k).",
    "duration": "90 Min",
    "price": 250000
  },
  {
    "id": "PKG-09",
    "name": "Hair Bleaching (Starts From)",
    "desc": "Bleaching rambut aman & merata (mulai dari Rp 150k).",
    "duration": "60 Min",
    "price": 150000
  },
  {
    "id": "PKG-10",
    "name": "Hair Perming",
    "desc": "Pengeritingan/tekstur rambut modern tahan lama.",
    "duration": "90 Min",
    "price": 300000
  },
  {
    "id": "PKG-11",
    "name": "Creambath",
    "desc": "Perawatan nutrisi rambut & pijat relaksasi kulit kepala.",
    "duration": "45 Min",
    "price": 70000
  },
  {
    "id": "PKG-12",
    "name": "Cornrow (Starts From)",
    "desc": "Kepang cornrow rapi & presisi (mulai dari Rp 450k).",
    "duration": "120 Min",
    "price": 450000
  },
  {
    "id": "PKG-13",
    "name": "Braid Box (Starts From)",
    "desc": "Kepang braid box stylish (mulai dari Rp 450k).",
    "duration": "120 Min",
    "price": 450000
  },
  {
    "id": "PKG-14",
    "name": "Head Shave",
    "desc": "Cukur bersih kepala dengan hot towel & aftershave.",
    "duration": "30 Min",
    "price": 80000
  },
  {
    "id": "ADD-01",
    "name": "Add On Bleaching",
    "desc": "Tambahan biaya bleaching (kelipatan per tingkat/takaran).",
    "duration": "Add-On",
    "price": 50000
  },
  {
    "id": "ADD-02",
    "name": "Add On Coloring",
    "desc": "Tambahan biaya pewarnaan (kelipatan per takaran/panjang).",
    "duration": "Add-On",
    "price": 50000
  },
  {
    "id": "ADD-03",
    "name": "Add On Braid Box",
    "desc": "Tambahan biaya kepang braid box (sesuai tingkat kerumitan).",
    "duration": "Add-On",
    "price": 50000
  },
  {
    "id": "ADD-04",
    "name": "Add On Cornrow",
    "desc": "Tambahan biaya kepang cornrow (sesuai pola/panjang).",
    "duration": "Add-On",
    "price": 50000
  }
]);
  const [isAddPackageOpen, setIsAddPackageOpen] = useState(false);
  const [editingPackageId, setEditingPackageId] = useState<string | null>(null);
  const [newPackageForm, setNewPackageForm] = useState({
    name: "",
    desc: "",
    duration: "45 Min",
    price: 70000,
    branchId: "all" as "all" | "cabang1" | "cabang2",
  });

  useEffect(() => {
    try {
      const seeded = localStorage.getItem("monokrom_pricelist_v1");
      if (!seeded) {
        localStorage.setItem("monokrom_pricelist_v1", "1");
        localStorage.setItem("monokrom_packages", JSON.stringify(packageList));
        return;
      }
      const savedPkg = localStorage.getItem("monokrom_packages");
      if (savedPkg) {
        const parsed = JSON.parse(savedPkg);
        if (Array.isArray(parsed) && parsed.length > 0) setPackageList(parsed);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const openEditPackage = (pkg: PackageItem) => {
    setEditingPackageId(pkg.id);
    setNewPackageForm({
      name: pkg.name,
      desc: pkg.desc,
      duration: pkg.duration,
      price: pkg.price,
      branchId: pkg.branchId || "all",
    });
    setIsAddPackageOpen(true);
  };

  const handleCreatePackage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPackageForm.name.trim()) {
      showToast("Harap isi nama paket layanan!", "error");
      return;
    }
    if (editingPackageId) {
      const updated = packageList.map((p) =>
        p.id === editingPackageId
          ? {
              ...p,
              name: newPackageForm.name.trim(),
              desc: newPackageForm.desc.trim() || "Layanan grooming & styling profesional Monokrom Hair Studio.",
              duration: newPackageForm.duration || "45 Min",
              price: Number(newPackageForm.price) || 0,
              branchId: newPackageForm.branchId || "all",
            }
          : p
      );
      setPackageList(updated);
      const editedPkg = updated.find((p) => p.id === editingPackageId);
      if (editedPkg) {
        fetch("/api/packages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(editedPkg),
        }).catch(() => {});
      }
      setEditingPackageId(null);
      setIsAddPackageOpen(false);
      showToast("Paket layanan berhasil diperbarui!");
      return;
    }

    const newPkg: PackageItem = {
      id: `PKG-${Date.now().toString().slice(-4)}`,
      name: newPackageForm.name.trim(),
      desc: newPackageForm.desc.trim() || "Layanan grooming & styling profesional Monokrom Hair Studio.",
      duration: newPackageForm.duration || "45 Min",
      price: Number(newPackageForm.price) || 0,
      branchId: newPackageForm.branchId || "all",
    };
    const updated = [newPkg, ...packageList];
    setPackageList(updated);
    fetch("/api/packages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newPkg),
    }).catch(() => {});
    setIsAddPackageOpen(false);
    setNewPackageForm({
      name: "",
      desc: "",
      duration: "45 Min",
      price: 70000,
      branchId: "all",
    });
    showToast("Paket layanan baru berhasil ditambahkan dan tampil di POS & Landing Page!");
  };

  const handleDeletePackage = (id: string) => {
    setConfirmModal({
      title: "Hapus Paket Layanan",
      message: "Apakah Anda yakin ingin menghapus paket layanan ini? Paket akan otomatis hilang dari POS dan Landing Page.",
      onConfirm: () => {
        fetch(`/api/packages?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
        setPackageList((prev) => prev.filter((p) => p.id !== id));
        setConfirmModal(null);
        showToast("Paket layanan berhasil dihapus.");
      },
    });
  };

  // Inventory CRUD uses openEditStock + isAddStockOpen inline form

  // Master Registered Capsters (Didaftarkan di Super Admin)
  const [registeredCapsters, setRegisteredCapsters] = useState<RegisteredCapster[]>([]);

  const [capsterPageMode, setCapsterPageMode] = useState<"list" | "form">("list");
  const [editingCapsterId, setEditingCapsterId] = useState<string | null>(null);
  const [newCapsterForm, setNewCapsterForm] = useState({
    name: "",
    branchId: "cabang1" as "cabang1" | "cabang2",
    role: "Senior Barber",
    nikKtp: "",
    address: "",
    phone: "",
    baseMonthlyPay: 1300000,
    serviceCommissionRate: 40,
    serviceCommissionType: "percent" as "percent" | "fixed",
    productCommissionRate: 10,
    productCommissionType: "percent" as "percent" | "fixed",
    treatmentCommissions: [] as { serviceName: string; type: "percent" | "fixed"; value: number }[],
    photoUrl: "" as string,
  });
  const [createdCapsterCredential, setCreatedCapsterCredential] = useState<RegisteredCapster | null>(null);

  useEffect(() => {
    const loadCapstersFromDb = async () => {
      try {
        const res = await fetch("/api/capsters", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.capsters)) {
            setRegisteredCapsters(data.capsters);
            localStorage.setItem("monokrom_registered_capsters", JSON.stringify(data.capsters));
            return;
          }
        }
      } catch (e) {
        console.error(e);
      }
      try {
        const saved = localStorage.getItem("monokrom_registered_capsters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setRegisteredCapsters(parsed);
          }
        }
      } catch (e) {
        console.error(e);
      }
    };
    loadCapstersFromDb();
  }, []);

  const openAddCapsterPage = () => {
    setEditingCapsterId(null);
    setNewCapsterForm({
      name: "",
      branchId: "cabang1",
      role: "Senior Barber",
      nikKtp: "",
      address: "",
      phone: "",
      baseMonthlyPay: 1300000,
      serviceCommissionRate: 40,
      serviceCommissionType: "percent",
      productCommissionRate: 10,
      productCommissionType: "percent",
      treatmentCommissions: [],
      photoUrl: "",
    });
    setCapsterPageMode("form");
  };

  const openEditCapsterPage = (c: RegisteredCapster) => {
    setEditingCapsterId(c.id);
    setNewCapsterForm({
      name: c.name,
      branchId: c.branchId,
      role: c.role,
      nikKtp: c.nikKtp || "",
      address: c.address || "",
      phone: c.phone || "",
      baseMonthlyPay: c.baseMonthlyPay || 1300000,
      serviceCommissionRate: c.serviceCommissionRate || 40,
      serviceCommissionType: c.serviceCommissionType === "fixed" ? "fixed" : "percent",
      productCommissionRate: c.productCommissionRate || 10,
      productCommissionType: c.productCommissionType === "fixed" ? "fixed" : "percent",
      treatmentCommissions: Array.isArray(c.treatmentCommissions) ? c.treatmentCommissions : [],
      photoUrl: c.photoUrl || "",
    });
    setCapsterPageMode("form");
  };

  const handleSaveCapster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCapsterForm.name.trim()) {
      showToast("Harap isi nama lengkap capster!", "error");
      return;
    }

    const branchNameStr =
      newCapsterForm.branchId === "cabang1"
        ? "Studio 1 — Syeh Quro"
        : "Studio 2 — Telukjambe";

    if (editingCapsterId) {
      // Update existing capster
      const updatedList = registeredCapsters.map((c) =>
        c.id === editingCapsterId
          ? {
              ...c,
              name: newCapsterForm.name.trim(),
              branchId: newCapsterForm.branchId,
              branchName: branchNameStr,
              role: newCapsterForm.role,
              nikKtp: newCapsterForm.nikKtp.trim(),
              address: newCapsterForm.address.trim(),
              phone: newCapsterForm.phone.trim(),
              baseMonthlyPay: Number(newCapsterForm.baseMonthlyPay) || 1300000,
              serviceCommissionRate: Number(newCapsterForm.serviceCommissionRate) || 40,
              serviceCommissionType: newCapsterForm.serviceCommissionType,
              productCommissionRate: Number(newCapsterForm.productCommissionRate) || 10,
              productCommissionType: newCapsterForm.productCommissionType,
              treatmentCommissions: newCapsterForm.treatmentCommissions || [],
              photoUrl: newCapsterForm.photoUrl || null,
            }
          : c
      );
      setRegisteredCapsters(updatedList);
      localStorage.setItem("monokrom_registered_capsters", JSON.stringify(updatedList));
      const editedCap = updatedList.find((c) => c.id === editingCapsterId);
      if (editedCap) {
        fetch("/api/capsters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(editedCap),
        }).catch(() => {});
      }
      setCapsterPageMode("list");
      setEditingCapsterId(null);
      showToast("Data capster berhasil diperbarui di database!");
      return;
    }

    // Create new capster
    const nextNum = registeredCapsters.length + 1;
    const newId = `MKS-${nextNum < 10 ? "0" + nextNum : nextNum}`;

    const baseUsername = newCapsterForm.name
      .trim()
      .toLowerCase()
      .split(/\s+/)[0]
      .replace(/[^a-z0-9]/g, "");
    const isTaken = registeredCapsters.some((c) => c.username === baseUsername);
    const finalUsername = isTaken ? `${baseUsername}${nextNum}` : baseUsername;
    const finalPassword = `${finalUsername}123`;

    const newCapster: RegisteredCapster = {
      id: newId,
      name: newCapsterForm.name.trim(),
      branchId: newCapsterForm.branchId,
      branchName: branchNameStr,
      role: newCapsterForm.role,
      username: finalUsername,
      password: finalPassword,
      nikKtp: newCapsterForm.nikKtp.trim(),
      address: newCapsterForm.address.trim(),
      phone: newCapsterForm.phone.trim(),
      baseMonthlyPay: Number(newCapsterForm.baseMonthlyPay) || 1300000,
      serviceCommissionRate: Number(newCapsterForm.serviceCommissionRate) || 40,
      serviceCommissionType: newCapsterForm.serviceCommissionType,
      productCommissionRate: Number(newCapsterForm.productCommissionRate) || 10,
      productCommissionType: newCapsterForm.productCommissionType,
      treatmentCommissions: newCapsterForm.treatmentCommissions || [],
      photoUrl: newCapsterForm.photoUrl || null,
    };

    try {
      const res = await fetch("/api/capsters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCapster),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || "Gagal menyimpan capster ke database.", "error");
        return;
      }
    } catch {
      showToast("Koneksi gagal saat menyimpan capster.", "error");
      return;
    }

    const updatedList = [...registeredCapsters, newCapster];
    setRegisteredCapsters(updatedList);
    localStorage.setItem("monokrom_registered_capsters", JSON.stringify(updatedList));

    setCreatedCapsterCredential(newCapster);
    setCapsterPageMode("list");
  };

  const handleDeleteCapster = (id: string) => {
    setConfirmModal({
      title: "Hapus Capster Terdaftar",
      message: `Apakah Anda yakin ingin menghapus capster dengan ID ${id} dari daftar resmi?`,
      onConfirm: () => {
        fetch(`/api/capsters?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
        setRegisteredCapsters((prev) => {
          const updatedList = prev.filter((c) => c.id !== id);
          localStorage.setItem("monokrom_registered_capsters", JSON.stringify(updatedList));
          return updatedList;
        });
        setConfirmModal(null);
        showToast(`Capster ${id} berhasil dihapus.`);
      },
    });
  };

  // Bookings State (Reservasi Masuk)
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const orderAudioRef = useRef<HTMLAudioElement | null>(null);

  const playOrderChime = () => {
    try {
      if (!orderAudioRef.current) {
        orderAudioRef.current = new Audio("/sounds/booking-alert.mp3");
      }
      if (!orderAudioRef.current.paused && !orderAudioRef.current.ended) {
        return;
      }
      orderAudioRef.current.currentTime = 0;
      orderAudioRef.current.play().catch(() => {
        // Fallback Web Audio chime if browser blocks MP3 autoplay
        try {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return;
          if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
          const ctx = audioCtxRef.current;
          if (ctx.state === "suspended") ctx.resume().catch(() => {});
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(880, now);
          gain.gain.setValueAtTime(0.25, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.3);
        } catch {
          // Ignore
        }
      });
    } catch {
      // Ignore audio errors
    }
  };

  const syncOfflineQueueNow = async (silent = false) => {
    const queue = getOfflineQueue();
    setOfflineQueueCount(queue.length);
    if (queue.length === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setIsSyncingOffline(true);
    try {
      const result = await flushOfflineQueue();
      setOfflineQueueCount(result.remainingCount);
      if (result.syncedCount > 0) {
        if (!silent) {
          showToast(`${result.syncedCount} data offline berhasil disinkronkan ke database!`);
        }
        await refreshWorkspaceFromDb();
      } else if (result.lastError && !silent) {
        showToast(`Sinkronisasi tertunda: ${result.lastError}`, "error");
      }
    } finally {
      setIsSyncingOffline(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    setOfflineQueueCount(getOfflineQueue().length);
    if (navigator.onLine && getOfflineQueue().length > 0) {
      syncOfflineQueueNow(true);
    }
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueueNow(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      showToast("Koneksi internet terputus. Mode Offline aktif — transaksi & presensi akan disimpan di perangkat.", "error");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync ALL operational data from Neon PostgreSQL (/api/workspace)
  const refreshWorkspaceFromDb = async () => {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch("/api/workspace", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) {
        if (res.status >= 500 || res.status === 401 || res.status === 403) {
          reportClientDiagnostic({
            errorCode: res.status >= 500 ? "POS-API-001" : "POS-API-002",
            message: `Workspace API returned HTTP ${res.status}`,
            route: "/admin",
            endpoint: "/api/workspace",
            httpStatus: res.status,
            durationMs: Date.now() - startedAt,
          });
        }
        return;
      }
      const data = await res.json();
      if (!data.ok) return;
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (data.pagination?.transactions) {
        setHasMoreTransactions(Boolean(data.pagination.transactions.hasMore));
        setNextTransactionsCursor(data.pagination.transactions.nextCursor || null);
      } else if (data.pagination) {
        setHasMoreTransactions(Boolean(data.pagination.hasMoreTransactions));
        setNextTransactionsCursor(data.pagination.nextTransactionsCursor || null);
      }
      if (Array.isArray(data.expenses)) setExpenseList(data.expenses);
      if (Array.isArray(data.payrollPayments)) setPayrollPayments(data.payrollPayments);
      if (Array.isArray(data.inventory)) setStockList(data.inventory);
      if (Array.isArray(data.promos)) setPromoList(data.promos);
      if (Array.isArray(data.packages)) setPackageList(data.packages);
      if (Array.isArray(data.attendance)) setAttendanceList(data.attendance);
      if (data.attendanceCounts && typeof data.attendanceCounts === "object") {
        setAttendanceCounts(data.attendanceCounts as Record<string, number>);
      }
      if (Array.isArray(data.kasbon)) setKasbonList(data.kasbon);
      if (Array.isArray(data.reviews)) setReviewList(data.reviews);
      if (Array.isArray(data.capsters)) setRegisteredCapsters(data.capsters);
      if (Array.isArray(data.customers)) setCustomerList(data.customers);
      if (data.settings) {
        setStudioSettings(data.settings);
        setLastSavedStudioSettings(data.settings);
      }
      saveOfflineWorkspaceSnapshot({
        bookings: Array.isArray(data.bookings) ? data.bookings : [],
        transactions: Array.isArray(data.transactions) ? data.transactions.slice(0, 200) : [],
        inventory: Array.isArray(data.inventory) ? data.inventory : [],
        promos: Array.isArray(data.promos) ? data.promos : [],
        packages: Array.isArray(data.packages) ? data.packages : [],
        attendance: Array.isArray(data.attendance)
          ? data.attendance.slice(0, 150).map((a: AttendanceItem) => ({ ...a, photoUrl: null }))
          : [],
        capsters: Array.isArray(data.capsters) ? data.capsters : [],
        customers: Array.isArray(data.customers) ? data.customers.slice(0, 300) : [],
        settings: data.settings || null,
      });
    } catch (e) {
      const snapshot = loadOfflineWorkspaceSnapshot();
      if (snapshot) {
        if (Array.isArray(snapshot.bookings)) setBookings(snapshot.bookings as BookingItem[]);
        if (Array.isArray(snapshot.transactions)) setTransactions(snapshot.transactions as TransactionItem[]);
        if (Array.isArray(snapshot.inventory)) setStockList(snapshot.inventory as StockItem[]);
        if (Array.isArray(snapshot.promos)) setPromoList(snapshot.promos as PromoCode[]);
        if (Array.isArray(snapshot.packages)) setPackageList(snapshot.packages as PackageItem[]);
        if (Array.isArray(snapshot.attendance)) setAttendanceList(snapshot.attendance as AttendanceItem[]);
        if (Array.isArray(snapshot.capsters)) setRegisteredCapsters(snapshot.capsters as Parameters<typeof setRegisteredCapsters>[0]);
        if (Array.isArray(snapshot.customers)) setCustomerList(snapshot.customers as Parameters<typeof setCustomerList>[0]);
        if (snapshot.settings && typeof snapshot.settings === "object") {
          setStudioSettings(snapshot.settings as Parameters<typeof setStudioSettings>[0]);
          setLastSavedStudioSettings(snapshot.settings as Parameters<typeof setLastSavedStudioSettings>[0]);
        }
      }
      const errObj = e instanceof Error ? e : new Error("Workspace sync error");
      const isTimeout = errObj.name === "AbortError";
      if (typeof navigator === "undefined" || navigator.onLine) {
        reportClientDiagnostic({
          errorCode: classifyClientError({ message: errObj.message, name: errObj.name, isTimeout }),
          message: isTimeout ? "Workspace sync timeout (>15s)." : errObj.message,
          route: "/admin",
          endpoint: "/api/workspace",
          durationMs: Date.now() - startedAt,
        });
      }
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const loadMoreTransactions = async () => {
    if (!nextTransactionsCursor || isLoadingMoreTrx) return;
    setIsLoadingMoreTrx(true);
    try {
      const qs = new URLSearchParams({
        trxCursorIso: nextTransactionsCursor.createdAtIso,
        trxCursorId: nextTransactionsCursor.id,
        trxLimit: "500",
      });
      const res = await fetch(`/api/workspace?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok || !Array.isArray(data.transactions)) return;
      setTransactions((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const appended = (data.transactions as TransactionItem[]).filter((t) => !seen.has(t.id));
        return [...prev, ...appended];
      });
      if (data.pagination) {
        setHasMoreTransactions(Boolean(data.pagination.hasMoreTransactions));
        setNextTransactionsCursor(data.pagination.nextTransactionsCursor || null);
      }
    } catch {
      showToast("Gagal memuat transaksi lebih lama.", "error");
    } finally {
      setIsLoadingMoreTrx(false);
    }
  };

  const loadDiagnostics = async (overrides?: {
    date?: string;
    code?: string;
    branch?: string;
    browser?: string;
  }) => {
    if (user.role !== "super_admin") return;
    setDiagLoading(true);
    try {
      const params = new URLSearchParams();
      const d = overrides?.date ?? diagFilterDate;
      const c = overrides?.code ?? diagFilterCode;
      const b = overrides?.branch ?? diagFilterBranch;
      const br = overrides?.browser ?? diagFilterBrowser;
      if (d) params.set("date", d);
      if (c && c !== "all") params.set("code", c);
      if (b && b !== "all") params.set("branch", b);
      if (br) params.set("browser", br);
      const res = await fetch(`/api/diagnostics?${params.toString()}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        setDiagData({ summary: json.summary, logs: json.logs, heartbeats: json.heartbeats });
      }
    } catch {
      // Ignore
    } finally {
      setDiagLoading(false);
    }
  };

  // Global error, unhandled rejection, and lightweight 90s heartbeat monitoring
  useEffect(() => {
    if (!isAuthChecked) return;
    if (!diagDeviceIdRef.current) {
      try {
        const stored = sessionStorage.getItem("monokrom_diag_device");
        if (stored) {
          diagDeviceIdRef.current = stored;
        } else {
          const id = generateDiagId("COR").slice(0, 20);
          sessionStorage.setItem("monokrom_diag_device", id);
          diagDeviceIdRef.current = id;
        }
      } catch {
        diagDeviceIdRef.current = "DEV-" + Math.random().toString(36).slice(2, 8).toUpperCase();
      }
    }

    const onError = (event: ErrorEvent) => {
      const code = classifyClientError({
        message: event.message,
        name: event.error?.name,
        isRenderError: activeTab === "pos",
      });
      const errId = generateDiagId("ERR");
      reportClientDiagnostic({
        errorId: errId,
        errorCode: code,
        message: event.message || "JavaScript runtime error",
        stackTrace: event.error?.stack || `${event.filename || ""}:${event.lineno || 0}`,
        route: `/admin#${activeTab}`,
      });
      if (activeTab === "pos") {
        setPosErrorState({
          errorId: errId,
          code,
          title: "POS Kasir Mengalami Kendala",
          message: "Terjadi gangguan saat memuat modul POS. Laporan teknis sudah dikirim otomatis.",
        });
      }
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason : new Error(String(event.reason || "Unhandled rejection"));
      const code = classifyClientError({ message: reason.message, name: reason.name });
      reportClientDiagnostic({
        errorCode: code,
        message: reason.message,
        stackTrace: reason.stack || "",
        route: `/admin#${activeTab}`,
      });
    };

    const onOffline = () => {
      sendHeartbeatPing({
        deviceId: diagDeviceIdRef.current,
        activeTab,
        visibilityState: document.visibilityState,
        status: "offline",
      });
    };

    const onOnline = () => {
      sendHeartbeatPing({
        deviceId: diagDeviceIdRef.current,
        activeTab,
        visibilityState: document.visibilityState,
        status: "active",
      });
    };

    const onVis = () => {
      sendHeartbeatPing({
        deviceId: diagDeviceIdRef.current,
        activeTab,
        visibilityState: document.visibilityState,
        status: document.visibilityState === "hidden" ? "background" : "active",
      });
    };

    const onPageHide = () => {
      sendHeartbeatPing({
        deviceId: diagDeviceIdRef.current,
        activeTab,
        visibilityState: "pagehide",
        status: "closed",
        useBeacon: true,
      });
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    let hbTimer: ReturnType<typeof setInterval> | null = null;
    if (studioSettings.diagnosticsHeartbeatEnabled) {
      sendHeartbeatPing({
        deviceId: diagDeviceIdRef.current,
        activeTab,
        visibilityState: document.visibilityState,
        status: "active",
      });
      hbTimer = setInterval(() => {
        sendHeartbeatPing({
          deviceId: diagDeviceIdRef.current,
          activeTab,
          visibilityState: document.visibilityState,
          status: document.visibilityState === "hidden" ? "background" : navigator.onLine ? "active" : "offline",
        });
      }, 90000);
      window.addEventListener("offline", onOffline);
      window.addEventListener("online", onOnline);
      document.addEventListener("visibilitychange", onVis);
      window.addEventListener("pagehide", onPageHide);
    }

    return () => {
      if (hbTimer) clearInterval(hbTimer);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [isAuthChecked, activeTab, studioSettings.diagnosticsHeartbeatEnabled]);

  // POS initial render watchdog (detects POS-LOAD-001 if POS fails to mount within 8s)
  useEffect(() => {
    if (activeTab !== "pos") {
      setPosMountedReady(false);
      return;
    }
    setPosErrorState(null);
    const readyTimer = requestAnimationFrame(() => {
      setPosMountedReady(true);
    });
    const watchdog = setTimeout(() => {
      setPosMountedReady((ready) => {
        if (!ready) {
          const errId = generateDiagId("ERR");
          reportClientDiagnostic({
            errorId: errId,
            errorCode: "POS-LOAD-001",
            message: "POS Kasir load timeout (>8s)",
            route: "/admin#pos",
            durationMs: 8000,
          });
          setPosErrorState({
            errorId: errId,
            code: "POS-LOAD-001",
            title: "POS Kasir Melebihi Batas Waktu Muat",
            message: "Tampilan POS membutuhkan waktu terlalu lama untuk siap. Silakan muat ulang atau salin laporan.",
          });
        }
        return ready;
      });
    }, 8000);

    return () => {
      cancelAnimationFrame(readyTimer);
      clearTimeout(watchdog);
    };
  }, [activeTab]);

  useEffect(() => {
    if (!isAuthChecked) return;
    let lastSyncAt = Date.now();
    refreshWorkspaceFromDb();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        lastSyncAt = Date.now();
        refreshWorkspaceFromDb();
      }
    }, 60000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastSyncAt >= 15000) {
        lastSyncAt = Date.now();
        refreshWorkspaceFromDb();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isAuthChecked]);

  // Repeating alarm sound while there are un-ACC'd ("Menunggu") bookings for this branch
  const pendingBookingsCount = bookings.filter((b) => {
    const branchScope = user.role === "super_admin" ? selectedBranch : user.branch;
    const matchB = branchScope === "all" ? true : b.branchId === branchScope;
    return matchB && b.status === "Menunggu";
  }).length;

  useEffect(() => {
    if (user.role === "capster" || pendingBookingsCount === 0) return;

    // Play immediately and repeat every 3.5 seconds until ACC'd
    playOrderChime();
    const alarmInterval = setInterval(() => {
      playOrderChime();
    }, 3500);

    return () => clearInterval(alarmInterval);
  }, [pendingBookingsCount, user.role]);

  const [bookingFilterStatus, setBookingFilterStatus] = useState<string>("all");
  const [bookingSearchQuery, setBookingSearchQuery] = useState("");
  const [isAddBookingOpen, setIsAddBookingOpen] = useState(false);
  const [selectedBookingDetail, setSelectedBookingDetail] = useState<BookingItem | null>(null);
  const [newBookingForm, setNewBookingForm] = useState({
    customerName: "",
    phone: "",
    branchId: "cabang1" as "cabang1" | "cabang2",
    serviceName: "Signature Haircut & Style",
    capsterName: "Rudi Pratama",
    bookingDate: "Hari Ini (26 Nov 2026)",
    bookingTime: "11:00 WIB",
    notes: "",
  });

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBookingForm.customerName || !newBookingForm.phone) {
      showToast("Lengkapi nama pelanggan dan nomor WhatsApp!", "error");
      return;
    }
    const targetBranch =
      user.role === "capster"
        ? (user.branch as "cabang1" | "cabang2")
        : newBookingForm.branchId;

    const newB: BookingItem = {
      id: `BKG-2611-0${bookings.length + 1}`,
      customerName: newBookingForm.customerName,
      phone: newBookingForm.phone,
      branchId: targetBranch,
      branchName:
        targetBranch === "cabang1"
          ? "Studio 1 — Syeh Quro"
          : "Studio 2 — Telukjambe",
      serviceName: newBookingForm.serviceName,
      capsterName: newBookingForm.capsterName,
      bookingDate: newBookingForm.bookingDate,
      bookingTime: newBookingForm.bookingTime,
      status: "Terkonfirmasi",
      notes: newBookingForm.notes || "Booking manual via admin",
      createdAtIso: new Date().toISOString(),
      createdAt: `Hari Ini, ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} WIB`,
    };
    setBookings([newB, ...bookings]);
    fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newB),
    }).catch(() => {
      enqueueOfflineAction({
        url: "/api/bookings",
        method: "POST",
        body: newB as unknown as Record<string, unknown>,
        label: `Booking ${newB.customerName}`,
      });
      setOfflineQueueCount(getOfflineQueue().length);
    });
    setIsAddBookingOpen(false);
    setNewBookingForm({
      customerName: "",
      phone: "",
      branchId: "cabang1",
      serviceName: "Signature Haircut & Style",
      capsterName: "Rudi Pratama",
      bookingDate: "Hari Ini (26 Nov 2026)",
      bookingTime: "11:00 WIB",
      notes: "",
    });
    showToast("Jadwal booking berhasil ditambahkan!");
  };

  const updateBookingStatus = (
    id: string,
    newStatus: BookingItem["status"],
    bookingObj?: BookingItem
  ) => {
    setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status: newStatus } : b)));
    fetch("/api/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: newStatus }),
    }).catch(() => {
      enqueueOfflineAction({
        url: "/api/bookings",
        method: "PATCH",
        body: { id, status: newStatus },
        label: `Update Booking ${id}`,
      });
      setOfflineQueueCount(getOfflineQueue().length);
    });
    if (newStatus === "Sedang Dilayani" && bookingObj) {
      setCustomerName(bookingObj.customerName);
      setCustomerPhone(bookingObj.phone && bookingObj.phone !== "-" ? bookingObj.phone : "");
      setSelectedCapsterPos(bookingObj.capsterName);
      setActiveBookingIdPos(bookingObj.id);
      setActiveTab("pos");
      showToast(`Customer ${bookingObj.customerName} sedang dilayani! Mengalihkan ke kasir POS...`);
    }
  };

  // Helper cek jam bentrok / padat
  const isSlotClashing = (bkg: BookingItem) => {
    return bookings.some(
      (b) =>
        b.id !== bkg.id &&
        b.status !== "Dibatalkan" &&
        b.capsterName === bkg.capsterName &&
        b.bookingTime === bkg.bookingTime &&
        b.branchId === bkg.branchId
    );
  };

  // Attendance State
  const [attendanceList, setAttendanceList] = useState<AttendanceItem[]>([]);
  const [attendanceCounts, setAttendanceCounts] = useState<Record<string, number>>({});

  // Live Camera Attendance States
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [clockInForm, setClockInForm] = useState({
    capsterId: "",
  });
  const [clockInError, setClockInError] = useState("");
  const [clockInSuccess, setClockInSuccess] = useState("");
  const [previewPhotoModal, setPreviewPhotoModal] = useState<string | null>(null);
  const [loadingPhotoId, setLoadingPhotoId] = useState<string | null>(null);

  const handlePreviewAttendancePhoto = async (att: AttendanceItem) => {
    if (att.photoUrl) {
      setPreviewPhotoModal(att.photoUrl);
      return;
    }
    if (!att.hasPhoto) return;
    setLoadingPhotoId(att.id);
    try {
      const res = await fetch(`/api/attendance?id=${encodeURIComponent(att.id)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.photoUrl) {
        setAttendanceList((prev) =>
          prev.map((item) => (item.id === att.id ? { ...item, photoUrl: data.photoUrl } : item))
        );
        setPreviewPhotoModal(data.photoUrl);
      } else {
        showToast(data.error || "Foto presensi tidak tersedia.", "error");
      }
    } catch {
      showToast("Gagal memuat foto presensi.", "error");
    } finally {
      setLoadingPhotoId(null);
    }
  };

  const startLiveCamera = async () => {
    setClockInError("");
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast("Kamera WebRTC tidak didukung di browser ini. Silakan gunakan tombol kamera native di bawah.", "error");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      setMediaStream(stream);
      setIsCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
      }, 150);
    } catch (err: any) {
      console.error(err);
      setClockInError("Gagal membuka kamera: " + (err.message || "Izin kamera ditolak. Silakan izinkan akses kamera di browser."));
    }
  };

  const stopLiveCamera = () => {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      setMediaStream(null);
    }
    setIsCameraActive(false);
  };

  const takeLiveSnapshot = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

    // Watermark Monokrom
    const now = new Date();
    const watermark = `MONOKROM • ${now.toLocaleDateString("id-ID")} ${now.toLocaleTimeString("id-ID")} WIB`;
    ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
    ctx.fillRect(0, canvas.height - 35, canvas.width, 35);
    ctx.font = "bold 13px monospace";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(watermark, 15, canvas.height - 12);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setCapturedPhoto(dataUrl);
    stopLiveCamera();
  };

  const handleNativeCameraInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      const img = new window.Image();
      img.onload = () => {
        const maxW = 640;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setCapturedPhoto(canvas.toDataURL("image/jpeg", 0.72));
        } else {
          setCapturedPhoto(rawDataUrl);
        }
      };
      img.onerror = () => setCapturedPhoto(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const submitClockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setClockInError("");
    setClockInSuccess("");

    const inputId = clockInForm.capsterId.trim().toUpperCase();
    if (!inputId) {
      setClockInError("Harap masukkan ID Capster resmi Anda yang terdaftar di Super Admin!");
      return;
    }

    // 1. Verifikasi ID Capster di database Super Admin
    const foundCapster = registeredCapsters.find(
      (c) => c.id.toUpperCase() === inputId
    );

    if (!foundCapster) {
      setClockInError(
        `ID '${inputId}' TIDAK DITEMUKAN dalam database resmi Super Admin! Pastikan ID terdaftar (Contoh: MKS-01, MKS-02).`
      );
      return;
    }

    // 2. Verifikasi kesesuaian cabang
    const currentBranchContext = user.role === "capster" ? user.branch : selectedBranch;
    if (currentBranchContext !== "all" && foundCapster.branchId !== currentBranchContext) {
      setClockInError(
        `ID '${inputId}' (${foundCapster.name}) terdaftar di ${foundCapster.branchName}, tidak cocok untuk presensi di ${user.branchName}.`
      );
      return;
    }

    // 3. Wajib ambil foto selfie langsung (live camera)
    if (!capturedPhoto) {
      setClockInError("WAJIB mengambil foto selfie kehadiran langsung menggunakan kamera! Foto tidak boleh kosong.");
      return;
    }

    // 4. Periksa apakah sudah absen masuk pada tanggal hari ini (WIB)
    const now = new Date();
    const todayWibLabel = now.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const alreadyClockedIn = attendanceList.some(
      (a) => a.capsterId.toUpperCase() === inputId && a.date.includes(todayWibLabel)
    );
    if (alreadyClockedIn) {
      setClockInError(`Capster ${foundCapster.name} (${foundCapster.id}) SUDAH melakukan presensi masuk tanggal ${todayWibLabel}!`);
      return;
    }

    // 5. Cek jam masuk pagi (Batas toleransi sesuai General Settings dalam WIB)
    const wibNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const currentHours = wibNow.getUTCHours();
    const currentMinutes = wibNow.getUTCMinutes();
    const timeStr =
      now.toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
      }) + " WIB";

    const [limitH, limitM] = studioSettings.attendanceStartTime.split(":").map(Number);
    const limitTotalMin = (limitH || 10) * 60 + (limitM || 0);
    const clockInTotalMin = currentHours * 60 + currentMinutes;
    const isLate = clockInTotalMin > limitTotalMin;
    const lateMinutes = isLate ? clockInTotalMin - limitTotalMin : 0;
    const status: "Tepat Waktu" | "Terlambat" = isLate ? "Terlambat" : "Tepat Waktu";

    const newAttendance: AttendanceItem = {
      id: `ATT-${Date.now().toString().slice(-4)}`,
      capsterId: foundCapster.id,
      capsterName: foundCapster.name,
      branchId: foundCapster.branchId,
      role: foundCapster.role,
      clockIn: timeStr,
      clockOut: "Belum",
      status,
      date: todayWibLabel,
      photoUrl: capturedPhoto,
      lateMinutes,
    };

    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newAttendance),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok || !resData.ok) {
        setClockInError(resData.error || "Gagal menyimpan presensi ke server. Silakan coba lagi.");
        return;
      }
      const savedAttendance: AttendanceItem = {
        ...newAttendance,
        id: resData.id || newAttendance.id,
        hasPhoto: Boolean(newAttendance.photoUrl),
      };
      setAttendanceList([savedAttendance, ...attendanceList]);
      setAttendanceCounts((prev) => ({
        ...prev,
        [foundCapster.id]: (prev[foundCapster.id] ?? attendanceList.filter((a) => a.capsterId === foundCapster.id).length) + 1,
      }));
      setClockInSuccess(
        `Presensi Berhasil! [${foundCapster.id}] ${foundCapster.name} hadir pukul ${timeStr}. Status: ${status} ${isLate ? `(Terlambat ${lateMinutes} menit - Batas ${studioSettings.attendanceStartTime} WIB)` : "(Tepat Waktu)"}.`
      );
      setClockInForm({ capsterId: "" });
      setCapturedPhoto(null);
    } catch {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        enqueueOfflineAction({
          url: "/api/attendance",
          method: "POST",
          body: newAttendance as unknown as Record<string, unknown>,
          label: `Absen Masuk ${foundCapster.name}`,
        });
        setOfflineQueueCount(getOfflineQueue().length);
        setAttendanceList([
          { ...newAttendance, hasPhoto: Boolean(newAttendance.photoUrl) },
          ...attendanceList,
        ]);
        setClockInSuccess(
          `Mode Offline: Presensi [${foundCapster.id}] ${foundCapster.name} (${timeStr}) disimpan di perangkat & akan otomatis dikirim saat online.`
        );
        setClockInForm({ capsterId: "" });
        setCapturedPhoto(null);
        return;
      }
      setClockInError("Koneksi gagal saat menyimpan presensi ke server.");
    }
  };

  const handleClockOut = async (attId: string) => {
    try {
      const res = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: attId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal mencatat absen pulang.", "error");
        return;
      }
      setAttendanceList((prev) =>
        prev.map((a) => (a.id === attId ? { ...a, clockOut: data.clockOut || "Selesai" } : a))
      );
      showToast(`Absen pulang berhasil dicatat (${data.clockOut})!`);
    } catch {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const offlineClockOut =
          new Date().toLocaleTimeString("id-ID", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit",
            minute: "2-digit",
          }) + " WIB";
        enqueueOfflineAction({
          url: "/api/attendance",
          method: "PATCH",
          body: { id: attId },
          label: `Absen Pulang ${attId}`,
        });
        setOfflineQueueCount(getOfflineQueue().length);
        setAttendanceList((prev) =>
          prev.map((a) => (a.id === attId ? { ...a, clockOut: offlineClockOut } : a))
        );
        showToast(`Mode Offline: Absen pulang (${offlineClockOut}) masuk antrean sinkronisasi.`);
        return;
      }
      showToast("Koneksi gagal saat mencatat absen pulang.", "error");
    }
  };

  const handleSaveAttendanceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAttendance || isSavingAttendanceEdit) return;
    setIsSavingAttendanceEdit(true);
    try {
      const res = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingAttendance.id,
          clockIn: editingAttendance.clockIn,
          clockOut: editingAttendance.clockOut,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || "Gagal memperbarui jam absensi.", "error");
        return;
      }
      setAttendanceList((prev) =>
        prev.map((a) =>
          a.id === editingAttendance.id
            ? {
                ...a,
                clockIn: data.clockIn,
                clockOut: data.clockOut,
                status: data.status,
                lateMinutes: data.lateMinutes,
              }
            : a
        )
      );
      showToast(
        `Jam absen ${editingAttendance.capsterName} diperbarui (${data.clockIn} • ${data.status}).`
      );
      setEditingAttendance(null);
    } catch {
      showToast("Koneksi gagal saat menyimpan perubahan jam absensi.", "error");
    } finally {
      setIsSavingAttendanceEdit(false);
    }
  };

  // Filtered views based on selectedBranch & user role
  const effectiveBranch = user.role === "super_admin" ? selectedBranch : user.branch;

  const filteredKasbon = kasbonList.filter((k) =>
    effectiveBranch === "all" ? true : k.branchId === effectiveBranch
  );

  const filteredStock = stockList.filter((s) =>
    effectiveBranch === "all" ? true : s.branchId === effectiveBranch
  );

  const getWibYmdOffset = (offsetDays = 0) => {
    const dt = new Date(Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 86400000);
    return dt.toISOString().slice(0, 10);
  };

  const parseIndoShortDateToYmd = (dateStr: string): string => {
    const m = String(dateStr || "").match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)\s+(\d{4})/i);
    if (!m) return "";
    const months: Record<string, string> = {
      jan: "01", feb: "02", mar: "03", apr: "04", mei: "05", jun: "06",
      jul: "07", agu: "08", sep: "09", okt: "10", nov: "11", des: "12",
    };
    const mm = months[m[2].toLowerCase()];
    if (!mm) return "";
    return `${m[3]}-${mm}-${m[1].padStart(2, "0")}`;
  };

  const [todayWibYmd, setTodayWibYmd] = useState("");
  const [yesterdayWibYmd, setYesterdayWibYmd] = useState("");
  useEffect(() => {
    setTodayWibYmd(getWibYmdOffset(0));
    setYesterdayWibYmd(getWibYmdOffset(-1));
  }, []);
  const pendingKasbonNotifs =
    user.role === "capster"
      ? []
      : filteredKasbon.filter((k) => k.status === "Menunggu");
  const lateTodayNotifs =
    user.role === "capster" || !todayWibYmd
      ? []
      : attendanceList.filter(
          (a) =>
            (effectiveBranch === "all" ? true : a.branchId === effectiveBranch) &&
            a.status === "Terlambat" &&
            parseIndoShortDateToYmd(a.date) === todayWibYmd
        );
  const pendingBookingNotifs =
    user.role === "capster"
      ? []
      : bookings.filter(
          (b) =>
            (effectiveBranch === "all" ? true : b.branchId === effectiveBranch) &&
            b.status === "Menunggu"
        );
  const totalNotifCount =
    pendingKasbonNotifs.length + lateTodayNotifs.length + pendingBookingNotifs.length;

  useEffect(() => {
    if (!isAuthChecked || user.role === "capster") return;
    const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
    const storageKey = `monokrom_notif_auto_open_${user.id || user.role}`;
    const checkAndAutoOpen = () => {
      if (totalNotifCount === 0) return;
      try {
        const lastRaw = localStorage.getItem(storageKey);
        const lastTs = lastRaw ? Number(lastRaw) : 0;
        if (!lastTs || Date.now() - lastTs >= TWO_HOURS_MS) {
          setIsNotifOpen(true);
          localStorage.setItem(storageKey, String(Date.now()));
        }
      } catch {
        setIsNotifOpen(true);
      }
    };
    checkAndAutoOpen();
    const timer = setInterval(checkAndAutoOpen, 60000);
    return () => clearInterval(timer);
  }, [isAuthChecked, user.role, user.id, totalNotifCount]);

  const matchesDateFilter = (
    ymd: string,
    mode: "today" | "yesterday" | "7days" | "all" | "custom",
    customYmd: string
  ) => {
    if (mode === "all") return true;
    if (!ymd) return false;
    const todayYmd = getWibYmdOffset(0);
    if (mode === "today") return ymd === todayYmd;
    if (mode === "yesterday") return ymd === getWibYmdOffset(-1);
    if (mode === "7days") return ymd >= getWibYmdOffset(-6) && ymd <= todayYmd;
    return customYmd ? ymd === customYmd : true;
  };

  const normalizeCapsterName = (s?: string | null) =>
    String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

  const isSameCapster = (
    cap: { id?: string | null; name?: string | null },
    target: { capsterId?: string | null; capsterName?: string | null }
  ) => {
    if (cap.id && target.capsterId) {
      return cap.id.trim().toUpperCase() === target.capsterId.trim().toUpperCase();
    }
    const cName = normalizeCapsterName(cap.name);
    const tName = normalizeCapsterName(target.capsterName);
    return Boolean(cName && tName && cName === tName);
  };

  const filteredAttendance = attendanceList.filter((a) => {
    const matchBranch = effectiveBranch === "all" ? true : a.branchId === effectiveBranch;
    const matchPersonal =
      user.role === "capster"
        ? isSameCapster({ id: user.capsterId, name: user.name }, { capsterId: a.capsterId, capsterName: a.capsterName })
        : true;
    const matchDate = matchesDateFilter(
      parseIndoShortDateToYmd(a.date),
      attDateFilterMode,
      attSelectedDate
    );
    return matchBranch && matchPersonal && matchDate;
  });

  const filteredBookings = bookings.filter((b) => {
    const matchBranch = effectiveBranch === "all" ? true : b.branchId === effectiveBranch;
    const matchCapsterPersonal =
      user.role === "capster" && capsterBookingViewMode === "my"
        ? normalizeCapsterName(b.capsterName) === normalizeCapsterName(user.name)
        : true;
    const matchStatus = bookingFilterStatus === "all" ? true : b.status === bookingFilterStatus;
    const matchSearch =
      !bookingSearchQuery ||
      b.customerName.toLowerCase().includes(bookingSearchQuery.toLowerCase()) ||
      b.phone.includes(bookingSearchQuery) ||
      b.capsterName.toLowerCase().includes(bookingSearchQuery.toLowerCase()) ||
      b.serviceName.toLowerCase().includes(bookingSearchQuery.toLowerCase());

    return matchBranch && matchCapsterPersonal && matchStatus && matchSearch;
  }).sort((a, b) => {
    const tA = a.createdAtIso ? Date.parse(a.createdAtIso) : 0;
    const tB = b.createdAtIso ? Date.parse(b.createdAtIso) : 0;
    return tB - tA;
  });

  const getPaymentSplitSummary = (methodStr: string, totalAmt: number) => {
    const safeMethod = String(methodStr || "");
    if (safeMethod.startsWith("Split")) {
      let tunai = 0;
      let nonTunai = 0;
      const matches = safeMethod.matchAll(/(QRIS|Tunai|Transfer)\s+Rp\s+([\d.]+)/gi);
      for (const m of matches) {
        const method = m[1].toLowerCase();
        const amt = Number(m[2].replace(/\./g, "")) || 0;
        if (method === "tunai") tunai += amt;
        else nonTunai += amt;
      }
      return { tunai, nonTunai, hasTunai: tunai > 0, hasNonTunai: nonTunai > 0 };
    }
    if (safeMethod === "Tunai") {
      return { tunai: totalAmt, nonTunai: 0, hasTunai: true, hasNonTunai: false };
    }
    return { tunai: 0, nonTunai: totalAmt, hasTunai: false, hasNonTunai: true };
  };

  const filteredTransactions = transactions.filter((t) => {
    const matchBranch = effectiveBranch === "all" ? true : t.branchId === effectiveBranch;
    const pm = String(t.paymentMethod || "");
    const matchPayment =
      trxPaymentFilter === "all"
        ? true
        : trxPaymentFilter === "Split"
        ? pm.startsWith("Split")
        : pm === trxPaymentFilter ||
          (pm.startsWith("Split") && pm.includes(trxPaymentFilter));
    const trxYmd = t.createdAtIso
      ? new Date(new Date(t.createdAtIso).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : "";
    const matchDate = matchesDateFilter(trxYmd, trxDateFilterMode, trxSelectedDate);
    const matchSearch =
      !trxSearchQuery ||
      t.invoiceNo.toLowerCase().includes(trxSearchQuery.toLowerCase()) ||
      t.customerName.toLowerCase().includes(trxSearchQuery.toLowerCase()) ||
      t.capsterName.toLowerCase().includes(trxSearchQuery.toLowerCase()) ||
      t.items.some((i) => i.name.toLowerCase().includes(trxSearchQuery.toLowerCase()));

    return matchBranch && matchPayment && matchDate && matchSearch;
  });

  const filteredExpenses = expenseList.filter((e) => {
    const matchBranch = effectiveBranch === "all" ? true : e.branchId === effectiveBranch;
    const matchDate = matchesDateFilter(e.expenseDate, trxDateFilterMode, trxSelectedDate);
    const q = trxSearchQuery.trim().toLowerCase();
    const matchSearch =
      !q ||
      e.description.toLowerCase().includes(q) ||
      e.category.toLowerCase().includes(q) ||
      e.expenseDate.includes(q);
    return matchBranch && matchDate && matchSearch;
  });

  const getLocalYmd = (isoStr?: string) => {
    const dt = isoStr ? new Date(isoStr) : new Date();
    if (Number.isNaN(dt.getTime())) return "";
    const wibDt = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
    const y = wibDt.getUTCFullYear();
    const m = String(wibDt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(wibDt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  // Financial Summary Metrics (Strict Today WIB)
  const dashboardTodayYmd = todayWibYmd;
  const dashboardYesterdayYmd = yesterdayWibYmd;

  const todayPaidTransactions = dashboardTodayYmd
    ? transactions.filter(
        (t) => t.status === "Lunas" && getLocalYmd(t.createdAtIso) === dashboardTodayYmd
      )
    : [];
  const yesterdayPaidTransactions = dashboardYesterdayYmd
    ? transactions.filter(
        (t) =>
          t.status === "Lunas" &&
          getLocalYmd(t.createdAtIso) === dashboardYesterdayYmd &&
          (effectiveBranch === "all" ? true : t.branchId === effectiveBranch)
      )
    : [];

  const incomeC1 = todayPaidTransactions
    .filter((t) => t.branchId === "cabang1")
    .reduce((sum, t) => sum + t.totalAmount, 0);

  const incomeC2 = todayPaidTransactions
    .filter((t) => t.branchId === "cabang2")
    .reduce((sum, t) => sum + t.totalAmount, 0);

  const customersC1 = transactions.filter(
    (t) => t.branchId === "cabang1" && getLocalYmd(t.createdAtIso) === dashboardTodayYmd
  ).length;
  const customersC2 = transactions.filter(
    (t) => t.branchId === "cabang2" && getLocalYmd(t.createdAtIso) === dashboardTodayYmd
  ).length;

  const currentIncome =
    effectiveBranch === "cabang1"
      ? incomeC1
      : effectiveBranch === "cabang2"
      ? incomeC2
      : incomeC1 + incomeC2;

  const yesterdayIncome = yesterdayPaidTransactions.reduce((sum, t) => sum + t.totalAmount, 0);
  const incomeGrowthPct =
    yesterdayIncome > 0
      ? Number((((currentIncome - yesterdayIncome) / yesterdayIncome) * 100).toFixed(1))
      : null;

  const currentCustomers =
    effectiveBranch === "cabang1"
      ? customersC1
      : effectiveBranch === "cabang2"
      ? customersC2
      : customersC1 + customersC2;

  // Finance Report Period Filtering (Harian / Mingguan / Bulanan)
  const MONTH_NAMES_ID = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];

  const getWeekBounds = (ymd: string) => {
    const [y, m, d] = ymd.split("-").map(Number);
    const monday = new Date(y, (m || 1) - 1, d || 1);
    monday.setHours(0, 0, 0, 0);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);
    return { monday, sunday };
  };

  const financeWeekBounds = getWeekBounds(financeSelectedDate);

  const financeFilteredTransactions = transactions.filter((t) => {
    if (effectiveBranch !== "all" && t.branchId !== effectiveBranch) return false;
    if (t.status !== "Lunas") return false;
    const ymd = getLocalYmd(t.createdAtIso);
    if (!ymd) return false;

    if (financePeriodMode === "daily") {
      return ymd === financeSelectedDate;
    }
    if (financePeriodMode === "weekly") {
      const monYmd = `${financeWeekBounds.monday.getFullYear()}-${String(financeWeekBounds.monday.getMonth() + 1).padStart(2, "0")}-${String(financeWeekBounds.monday.getDate()).padStart(2, "0")}`;
      const sunYmd = `${financeWeekBounds.sunday.getFullYear()}-${String(financeWeekBounds.sunday.getMonth() + 1).padStart(2, "0")}-${String(financeWeekBounds.sunday.getDate()).padStart(2, "0")}`;
      return ymd >= monYmd && ymd <= sunYmd;
    }
    const targetYm = `${financeSelectedYear}-${String(financeSelectedMonth).padStart(2, "0")}`;
    return ymd.startsWith(targetYm);
  });

  const financeIncomeLocal = financeFilteredTransactions.reduce(
    (sum, t) => sum + t.totalAmount,
    0
  );

  const getTransactionCommissionBreakdown = (t: TransactionItem) => {
    if (t.commissionSnapshot) {
      return {
        total: Number(t.commissionSnapshot.total) || 0,
        treatment: Number(t.commissionSnapshot.treatment) || 0,
        product: Number(t.commissionSnapshot.product) || 0,
        overtime: Number(t.commissionSnapshot.overtime) || 0,
      };
    }
    const cap = t.capsterId
      ? registeredCapsters.find((c) => c.id.toUpperCase() === t.capsterId!.toUpperCase())
      : registeredCapsters.find(
          (c) => c.name.trim().toLowerCase() === t.capsterName.trim().toLowerCase()
        );
    if (cap && (cap.treatmentCommissions?.length || cap.serviceCommissionRate !== undefined)) {
      let treatment = 0;
      let product = 0;
      let overtime = 0;
      const treatRules = Array.isArray(cap.treatmentCommissions) ? cap.treatmentCommissions : [];
      for (const item of t.items || []) {
        const qty = Number(item.quantity) || 1;
        const price = Number(item.price) || 0;
        const isProduct =
          item.type === "product" ||
          String(item.id || "").startsWith("ST-") ||
          stockList.some((s) => s.name === item.name);
        if (isProduct) {
          const pRate = Number(cap.productCommissionRate) || 0;
          product +=
            cap.productCommissionType === "fixed"
              ? pRate * qty
              : Math.round((price * qty * pRate) / 100);
        } else {
          const itemLower = item.name.trim().toLowerCase();
          const matchedTreat =
            treatRules.find((r) => r.serviceName.trim().toLowerCase() === itemLower) ||
            treatRules.find(
              (r) =>
                itemLower.includes(r.serviceName.trim().toLowerCase()) ||
                r.serviceName.trim().toLowerCase().includes(itemLower)
            );
          if (matchedTreat) {
            treatment +=
              matchedTreat.type === "fixed"
                ? (Number(matchedTreat.value) || 0) * qty
                : Math.round((price * qty * (Number(matchedTreat.value) || 0)) / 100);
          }
        }
      }
      if (t.isOvertime) {
        const sRate = Number(cap.serviceCommissionRate) || 0;
        overtime +=
          cap.serviceCommissionType === "fixed"
            ? sRate
            : Math.round((t.totalAmount * sRate) / 100);
      }
      return {
        total: treatment + product + overtime,
        treatment,
        product,
        overtime,
      };
    }
    return {
      total: Number(t.capsterCommission) || 0,
      treatment: 0,
      product: 0,
      overtime: 0,
    };
  };

  const financeCommissionLocal = financeFilteredTransactions.reduce(
    (sum, t) => sum + getTransactionCommissionBreakdown(t).total,
    0
  );

  const financeFilteredExpenses = expenseList.filter((e) => {
    if (effectiveBranch !== "all" && e.branchId !== effectiveBranch) return false;
    const [ey, em, ed] = String(e.expenseDate || "").split("-").map(Number);
    if (!ey || !em || !ed) return false;
    if (financePeriodMode === "daily") {
      return e.expenseDate === financeSelectedDate;
    }
    if (financePeriodMode === "weekly") {
      const dt = new Date(ey, em - 1, ed, 12, 0, 0);
      return dt >= financeWeekBounds.monday && dt <= financeWeekBounds.sunday;
    }
    return ey === financeSelectedYear && em === financeSelectedMonth;
  });

  const financeExpenseLocal = financeFilteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const financeFilteredPayrollPayments = payrollPayments.filter((p) => {
    if (effectiveBranch !== "all" && p.branchId !== effectiveBranch) return false;
    if (financePeriodMode === "monthly") {
      const targetYm = `${financeSelectedYear}-${String(financeSelectedMonth).padStart(2, "0")}`;
      return p.periodYm === targetYm;
    }
    if (!p.paidAtIso) return false;
    if (financePeriodMode === "daily") {
      return getLocalYmd(p.paidAtIso) === financeSelectedDate;
    }
    const dt = new Date(p.paidAtIso);
    return dt >= financeWeekBounds.monday && dt <= financeWeekBounds.sunday;
  });
  const financePayrollBasePaidLocal = financeFilteredPayrollPayments.reduce(
    (sum, p) => sum + (Number(p.basePayNet) || 0),
    0
  );
  const financeCogsLocal = financeFilteredTransactions.reduce((sum, t) => {
    return (
      sum +
      (t.items || []).reduce((itemSum, it) => {
        const isProd = it.type === "product" || String(it.id || "").startsWith("ST-");
        if (!isProd) return itemSum;
        return itemSum + (Number(it.costPrice) || 0) * (Number(it.quantity) || 1);
      }, 0)
    );
  }, 0);
  const financeIncome = serverFinanceSummary ? serverFinanceSummary.income : financeIncomeLocal;
  const financeCommission = serverFinanceSummary ? serverFinanceSummary.commission : financeCommissionLocal;
  const financeCogs = serverFinanceSummary ? serverFinanceSummary.cogs : financeCogsLocal;
  const financeExpense = serverFinanceSummary ? serverFinanceSummary.expense : financeExpenseLocal;
  const financePayrollBasePaid = serverFinanceSummary ? serverFinanceSummary.payrollBasePaid : financePayrollBasePaidLocal;
  const financeNetProfit = serverFinanceSummary
    ? serverFinanceSummary.netProfit
    : financeIncome - financeCommission - financeCogs - financeExpense - financePayrollBasePaid;
  const financeTrxCountDisplay = serverFinanceSummary
    ? serverFinanceSummary.trxCount
    : financeFilteredTransactions.length;

  const payrollPeriodYm = `${payrollSelectedYear}-${String(payrollSelectedMonth).padStart(2, "0")}`;
  const payrollPeriodLabel = `${MONTH_NAMES_ID[payrollSelectedMonth - 1]} ${payrollSelectedYear}`;

  useEffect(() => {
    if (!isAuthChecked) return;
    let active = true;
    setIsFinanceLoading(true);
    const qs = new URLSearchParams({
      branch: effectiveBranch,
      periodMode: financePeriodMode,
      selectedDate: financeSelectedDate,
      selectedMonth: String(financeSelectedMonth),
      selectedYear: String(financeSelectedYear),
      payrollYm: payrollPeriodYm,
    });
    fetch(`/api/reports?${qs.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.ok) return;
        if (json.financeSummary) setServerFinanceSummary(json.financeSummary);
        if (json.payrollCommByCapsterId && typeof json.payrollCommByCapsterId === "object") {
          setServerPayrollCommByCapsterId(json.payrollCommByCapsterId);
          setServerPayrollCommYm(String(json.payrollYm || payrollPeriodYm));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsFinanceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    isAuthChecked,
    effectiveBranch,
    financePeriodMode,
    financeSelectedDate,
    financeSelectedMonth,
    financeSelectedYear,
    payrollPeriodYm,
    transactions.length,
    expenseList.length,
    payrollPayments.length,
  ]);

  const getLatePenaltyBlocks = (clockInStr: string, startTimeStr: string): number => {
    const parseMin = (hhmm: string): number | null => {
      const m = String(hhmm || "").match(/(\d{1,2})[:.](\d{2})/);
      if (!m) return null;
      return Number(m[1]) * 60 + Number(m[2]);
    };
    const clockInMin = parseMin(clockInStr);
    const startMin = parseMin(startTimeStr);
    if (clockInMin === null || startMin === null || clockInMin <= startMin) return 0;
    return Math.ceil((clockInMin - startMin) / 180);
  };

  const payrollComputedRows = registeredCapsters
    .filter((c) => {
      if (user.role === "capster") {
        return isSameCapster({ id: user.capsterId, name: user.name }, { capsterId: c.id, capsterName: c.name });
      }
      if (effectiveBranch === "all") return true;
      return c.branchId === effectiveBranch;
    })
    .map((c) => {
      const capFullNameLower = normalizeCapsterName(c.name);
      const serverCapComm =
        serverPayrollCommYm === payrollPeriodYm
          ? serverPayrollCommByCapsterId[c.id.toUpperCase()] ||
            serverPayrollCommByCapsterId[`NAME:${capFullNameLower}`]
          : undefined;
      const monthTrx = transactions.filter((t) => {
        if (t.status !== "Lunas") return false;
        const matchesCap = t.capsterId
          ? t.capsterId.toUpperCase() === c.id.toUpperCase()
          : normalizeCapsterName(t.capsterName) === capFullNameLower;
        if (!matchesCap) return false;
        const ymd = getLocalYmd(t.createdAtIso);
        return ymd ? ymd.startsWith(payrollPeriodYm) : false;
      });
      const snapshotTrx = monthTrx.filter((t) => Boolean(t.commissionSnapshot));
      const legacyTrx = monthTrx.filter((t) => !t.commissionSnapshot);

      const legacyOvertimeTrx = legacyTrx.filter((t) => t.isOvertime);
      const legacyOvertimeOmset = legacyOvertimeTrx.reduce((sum, t) => sum + t.totalAmount, 0);
      const serviceComm = serverCapComm
        ? serverCapComm.serviceComm
        : snapshotTrx.reduce((sum, t) => sum + (Number(t.commissionSnapshot?.overtime) || 0), 0) +
          (c.serviceCommissionType === "fixed"
            ? legacyOvertimeTrx.length * (c.serviceCommissionRate || 0)
            : Math.round(legacyOvertimeOmset * ((c.serviceCommissionRate || 40) / 100)));

      const legacyProductItems = legacyTrx.flatMap((t) =>
        (t.items || []).filter(
          (it) =>
            it.type === "product" ||
            String(it.id || "").startsWith("ST-") ||
            stockList.some((s) => s.name === it.name)
        )
      );
      const legacyProductOmset = legacyProductItems.reduce(
        (sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1),
        0
      );
      const legacyProductQty = legacyProductItems.reduce(
        (sum, it) => sum + (Number(it.quantity) || 1),
        0
      );
      const prodComm = serverCapComm
        ? serverCapComm.productComm
        : snapshotTrx.reduce((sum, t) => sum + (Number(t.commissionSnapshot?.product) || 0), 0) +
          (c.productCommissionType === "fixed"
            ? legacyProductQty * (c.productCommissionRate || 0)
            : Math.round(legacyProductOmset * ((c.productCommissionRate || 10) / 100)));

      const treatmentRules = Array.isArray(c.treatmentCommissions) ? c.treatmentCommissions : [];
      const treatmentComm = serverCapComm
        ? serverCapComm.treatmentComm
        : snapshotTrx.reduce((sum, t) => sum + (Number(t.commissionSnapshot?.treatment) || 0), 0) +
          legacyTrx.reduce((sum, t) => {
            const trxTreatSum = (t.items || []).reduce((itemAcc, item) => {
              if (item.type === "product" || String(item.id || "").startsWith("ST-")) return itemAcc;
              const itemLower = item.name.trim().toLowerCase();
              const rule =
                treatmentRules.find((r) => r.serviceName.trim().toLowerCase() === itemLower) ||
                treatmentRules.find(
                  (r) =>
                    itemLower.includes(r.serviceName.trim().toLowerCase()) ||
                    r.serviceName.trim().toLowerCase().includes(itemLower)
                );
              if (!rule) return itemAcc;
              if (rule.type === "fixed") {
                return itemAcc + (Number(rule.value) || 0) * (Number(item.quantity) || 1);
              }
              return (
                itemAcc +
                Math.round(((Number(item.price) || 0) * (Number(item.quantity) || 1) * (Number(rule.value) || 0)) / 100)
              );
            }, 0);
            return sum + trxTreatSum;
          }, 0);

      const totalComm = serverCapComm ? serverCapComm.totalComm : serviceComm + prodComm + treatmentComm;
      const approvedKasbon = kasbonList
        .filter((k) => {
          if (k.capsterName.trim().toLowerCase() !== capFullNameLower || k.status !== "Disetujui") return false;
          const kYmd = parseIndoShortDateToYmd(k.date);
          return kYmd ? kYmd.startsWith(payrollPeriodYm) : true;
        })
        .reduce((sum, k) => sum + k.nominal, 0);

      const capAttendanceAll = attendanceList.filter(
        (a) => a.capsterId.toUpperCase() === c.id.toUpperCase()
      );
      const presentDatesByMonth = new Map<string, Set<string>>();
      capAttendanceAll.forEach((a) => {
        const ymd = parseIndoShortDateToYmd(a.date);
        if (!ymd) return;
        const ym = ymd.slice(0, 7);
        if (!presentDatesByMonth.has(ym)) presentDatesByMonth.set(ym, new Set());
        presentDatesByMonth.get(ym)!.add(ymd);
      });

      const presentDatesSet = presentDatesByMonth.get(payrollPeriodYm) || new Set<string>();
      const presentThisMonth = presentDatesSet.size;
      const wibNowPayroll = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const currentWibYm = wibNowPayroll.toISOString().slice(0, 7);
      const elapsedDaysInSelectedMonth =
        payrollPeriodYm === currentWibYm
          ? wibNowPayroll.getUTCDate()
          : payrollPeriodYm < currentWibYm
          ? new Date(payrollSelectedYear, payrollSelectedMonth, 0).getDate()
          : 0;
      const closedDatesSet = new Set(studioSettings.closedDates || []);
      const countAbsentDays = (ym: string, maxDay: number, presentSet: Set<string>) => {
        let absent = 0;
        for (let d = 1; d <= maxDay; d++) {
          const ymd = `${ym}-${String(d).padStart(2, "0")}`;
          if (!closedDatesSet.has(ymd) && !presentSet.has(ymd)) {
            absent++;
          }
        }
        return absent;
      };
      const absentDaysThisMonth = countAbsentDays(payrollPeriodYm, elapsedDaysInSelectedMonth, presentDatesSet);
      const monthlyLeaveLimit = Math.max(0, studioSettings.monthlyLeaveLimit ?? 4);
      const absencePenaltyPerDay = Math.max(0, studioSettings.absencePenaltyPerDay ?? 50000);
      const accumulateLeaveEnabled = studioSettings.accumulateLeaveEnabled !== false;
      const latePenaltyPercent = Math.max(0, Math.min(100, studioSettings.latePenaltyPercent ?? 25));

      let carriedOverLeave = 0;
      if (accumulateLeaveEnabled) {
        const priorMonths = Array.from(presentDatesByMonth.keys())
          .filter((ym) => ym < payrollPeriodYm)
          .sort();
        let carry = 0;
        for (const ym of priorMonths) {
          if (ym > currentWibYm) continue;
          const [py, pm] = ym.split("-").map(Number);
          const daysInPriorMonth =
            ym === currentWibYm
              ? wibNowPayroll.getUTCDate()
              : new Date(py, pm, 0).getDate();
          const priorPresentSet = presentDatesByMonth.get(ym) || new Set<string>();
          const absentPrior = countAbsentDays(ym, daysInPriorMonth, priorPresentSet);
          const limitPrior = monthlyLeaveLimit + carry;
          carry = Math.max(0, limitPrior - absentPrior);
        }
        carriedOverLeave = carry;
      }

      const totalBasePay = c.baseMonthlyPay || 0;
      const baseDaily = Math.round(totalBasePay / 30);
      const effectiveLeaveLimit = monthlyLeaveLimit + carriedOverLeave;
      const remainingLeaveDays = Math.max(0, effectiveLeaveLimit - absentDaysThisMonth);
      const excessLeaveDays = Math.max(0, absentDaysThisMonth - effectiveLeaveLimit);
      const absenceDeduction = Math.round((totalBasePay / 30) * excessLeaveDays);

      const lateRecordsByDate = new Map<string, number>();
      capAttendanceAll.forEach((a) => {
        if (a.status !== "Terlambat") return;
        const ymd = parseIndoShortDateToYmd(a.date);
        if (!ymd || !ymd.startsWith(payrollPeriodYm)) return;
        const blocks = getLatePenaltyBlocks(a.clockIn, studioSettings.attendanceStartTime);
        if (blocks > 0) {
          const prev = lateRecordsByDate.get(ymd) || 0;
          if (blocks > prev) lateRecordsByDate.set(ymd, blocks);
        }
      });
      const lateDaysCount = lateRecordsByDate.size;
      const lateTotalBlocks = Array.from(lateRecordsByDate.values()).reduce((sum, b) => sum + b, 0);
      const lateDeduction = Math.round(((totalBasePay / 30) * (latePenaltyPercent / 100)) * lateTotalBlocks);
      const basePayNet = Math.max(0, totalBasePay - absenceDeduction - lateDeduction);
      const takeHomePay = Math.max(0, basePayNet + totalComm - approvedKasbon);
      const paidRecord = payrollPayments.find(
        (p) => p.capsterId.toUpperCase() === c.id.toUpperCase() && p.periodYm === payrollPeriodYm
      );

      return {
        capster: c,
        daysPresent: presentThisMonth,
        absentDaysThisMonth,
        carriedOverLeave,
        effectiveLeaveLimit,
        remainingLeaveDays,
        excessLeaveDays,
        monthlyLeaveLimit,
        absenceDeduction,
        lateDaysCount,
        lateTotalBlocks,
        lateDeduction,
        totalBasePay,
        baseDaily,
        basePayNet,
        serviceComm,
        treatmentComm,
        prodComm,
        totalComm,
        approvedKasbon,
        takeHomePay,
        paidRecord,
      };
    });

  const handleMarkPayrollPaid = (row: (typeof payrollComputedRows)[number]) => {
    setConfirmModal({
      title: "Konfirmasi Pembayaran Gaji",
      message: `Tandai gaji ${row.capster.name} untuk periode ${payrollPeriodLabel} sebesar Rp ${row.takeHomePay.toLocaleString("id-ID")} sebagai SUDAH DIBAYAR? Gaji pokok Rp ${row.basePayNet.toLocaleString("id-ID")} akan tercatat di Laporan Keuangan.`,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsPayingCapsterId(row.capster.id);
        try {
          const res = await fetch("/api/payroll-payments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              capsterId: row.capster.id,
              periodYm: payrollPeriodYm,
              basePayNet: row.basePayNet,
              commissionTotal: row.totalComm,
              totalPaid: row.takeHomePay,
            }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json.ok) {
            showToast(json.error || "Gagal menandai gaji sudah dibayar.", "error");
            return;
          }
          setPayrollPayments((prev) => [
            json.payment as PayrollPaymentItem,
            ...prev.filter(
              (p) => !(p.capsterId.toUpperCase() === row.capster.id.toUpperCase() && p.periodYm === payrollPeriodYm)
            ),
          ]);
          showToast(`Gaji ${row.capster.name} (${payrollPeriodLabel}) ditandai Sudah Dibayar!`);
        } catch {
          showToast("Koneksi gagal saat menyimpan pembayaran gaji.", "error");
        } finally {
          setIsPayingCapsterId(null);
        }
      },
    });
  };

  const handleAddExpense = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (isSavingExpense) return;
    const desc = expenseForm.description.trim();
    const amt = Math.round(Number(expenseForm.amount) || 0);
    if (desc.length < 2) {
      showToast("Keterangan pengeluaran wajib diisi.", "error");
      return;
    }
    if (amt < 100) {
      showToast("Nominal pengeluaran minimal Rp 100.", "error");
      return;
    }
    const targetBranch: "cabang1" | "cabang2" =
      user.role === "branch_admin"
        ? user.branch === "cabang2"
          ? "cabang2"
          : "cabang1"
        : selectedBranch === "cabang2"
        ? "cabang2"
        : selectedBranch === "cabang1"
        ? "cabang1"
        : expenseForm.branchId;

    setIsSavingExpense(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: targetBranch,
          category: expenseForm.category,
          description: desc,
          amount: amt,
          expenseDate: expenseForm.expenseDate || financeSelectedDate,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        showToast(json.error || "Gagal mencatat pengeluaran.", "error");
        return;
      }
      setExpenseList((prev) => [json.expense as ExpenseItem, ...prev]);
      setExpenseForm((prev) => ({ ...prev, description: "", amount: 0 }));
      setIsAddExpenseModalOpen(false);
      showToast("Pengeluaran operasional berhasil dicatat!");
    } catch {
      showToast("Koneksi gagal saat menyimpan pengeluaran.", "error");
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handleDeleteExpense = (exp: ExpenseItem) => {
    setConfirmModal({
      title: "Yakin Hapus Pengeluaran?",
      message: `Catatan pengeluaran "${exp.description}" sebesar Rp ${exp.amount.toLocaleString("id-ID")} (${exp.expenseDate}) akan dihapus permanen dan Laba Bersih akan disesuaikan kembali.`,
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          const res = await fetch(`/api/expenses?id=${encodeURIComponent(exp.id)}`, {
            method: "DELETE",
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json.ok) {
            showToast(json.error || "Gagal menghapus pengeluaran.", "error");
            return;
          }
          setExpenseList((prev) => prev.filter((e) => e.id !== exp.id));
          showToast("Pengeluaran berhasil dihapus.");
        } catch {
          showToast("Koneksi gagal saat menghapus pengeluaran.", "error");
        }
      },
    });
  };

  const financePeriodLabel =
    financePeriodMode === "daily"
      ? (() => {
          const [y, m, d] = financeSelectedDate.split("-").map(Number);
          const dt = new Date(y, (m || 1) - 1, d || 1);
          return dt.toLocaleDateString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
          });
        })()
      : financePeriodMode === "weekly"
      ? `${financeWeekBounds.monday.toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
        })} - ${financeWeekBounds.sunday.toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}`
      : `${MONTH_NAMES_ID[financeSelectedMonth - 1]} ${financeSelectedYear}`;

  const financeAvailableYears = Array.from(
    new Set([
      financeSelectedYear,
      financeSelectedYear - 1,
      ...transactions
        .map((t) => (t.createdAtIso ? new Date(t.createdAtIso).getFullYear() : financeSelectedYear))
        .filter((y) => !Number.isNaN(y)),
    ])
  ).sort((a, b) => b - a);

  const handleExportFinanceCsv = () => {
    const header = ["Invoice", "Tanggal", "Cabang", "Pelanggan", "Capster", "Layanan/Produk", "Metode", "Nominal", "Komisi Capster", "Laba Bersih", "Status"];
    const rows = financeFilteredTransactions.map((t) => {
      const comm = getTransactionCommissionBreakdown(t).total;
      const net = Math.max(0, t.totalAmount - comm);
      return [
        t.invoiceNo,
        t.timestamp,
        t.branchId === "cabang1" ? "Syeh Quro" : "Telukjambe",
        t.customerName,
        t.capsterName,
        t.items.map((i) => `${i.name} (x${i.quantity})`).join("; "),
        t.paymentMethod,
        String(t.totalAmount),
        String(comm),
        String(net),
        t.status,
      ];
    });
    const csvContent = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-keuangan-${financePeriodMode}-${financePeriodLabel.replace(/\s+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Laporan keuangan berhasil diunduh!");
  };

  if (!isAuthChecked) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-sm text-center space-y-3 max-w-xs w-full">
          <div className="text-xs font-semibold uppercase tracking-widest text-zinc-800">
            {authNetworkError ? "Koneksi Timeout / Gagal Memuat" : "Memeriksa Sesi Login..."}
          </div>
          {authNetworkError && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors"
            >
              Muat Ulang
            </button>
          )}
        </div>
      </div>
    );
  }

  type TabId = typeof activeTab;
  interface SidebarSubItem {
    tab: TabId;
    label: string;
    badge?: number;
    onSelect?: () => void;
    icon: React.ReactNode;
  }
  interface SidebarMenuGroup {
    id: string;
    label: string;
    icon: React.ReactNode;
    items: SidebarSubItem[];
  }

  const pendingBookingBadge = filteredBookings.filter(
    (b) => b.status === "Menunggu" || b.status === "Terkonfirmasi"
  ).length;

  const iconProps = {
    className: "w-4 h-4 flex-shrink-0",
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: 1.9,
  } as const;

  const subIconProps = {
    className: "w-3.5 h-3.5 flex-shrink-0",
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: 1.9,
  } as const;

  const icons = {
    dashboard: (
      <svg {...iconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
    ),
    booking: (
      <svg {...iconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
    pos: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
      </svg>
    ),
    list: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012 2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
      </svg>
    ),
    calendar: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
    users: (
      <svg {...iconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    usersSub: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    tag: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    ),
    catalog: (
      <svg {...iconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
    packages: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    ),
    box: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
    clock: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    star: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
      </svg>
    ),
    finance: (
      <svg {...iconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    financeSub: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    percent: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
      </svg>
    ),
    doc: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
    wallet: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
    settings: (
      <svg {...iconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    settingsSub: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    activity: (
      <svg {...subIconProps}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
  };

  const sidebarGroups: SidebarMenuGroup[] =
    user.role === "capster"
      ? [
          {
            id: "cap_schedule",
            label: "Jadwal & Layanan",
            icon: icons.booking,
            items: [
              { tab: "bookings", label: "Jadwal Booking Saya", icon: icons.calendar },
            ],
          },
          {
            id: "cap_performance",
            label: "Kinerja & Kehadiran",
            icon: icons.users,
            items: [
              { tab: "attendance", label: "Riwayat Absensi", icon: icons.clock },
              { tab: "reviews", label: "Penilaian Pelanggan", icon: icons.star },
            ],
          },
          {
            id: "cap_income",
            label: "Pendapatan & Kasbon",
            icon: icons.finance,
            items: [
              { tab: "commissions", label: "Komisi Saya", icon: icons.percent },
              { tab: "payroll", label: "Slip Gaji", icon: icons.doc },
              { tab: "kasbon", label: "Pengajuan Kasbon", icon: icons.wallet },
            ],
          },
        ]
      : user.role === "branch_admin"
      ? [
          {
            id: "adm_ops",
            label: "Booking & Kasir",
            icon: icons.booking,
            items: [
              { tab: "bookings", label: "Booking Masuk", badge: pendingBookingBadge, icon: icons.calendar },
              { tab: "pos", label: "POS (Kasir Studio)", icon: icons.pos },
              { tab: "transactions", label: "Riwayat Transaksi", icon: icons.list },
            ],
          },
          {
            id: "adm_catalog",
            label: "Pelanggan & Inventaris",
            icon: icons.catalog,
            items: [
              { tab: "customers", label: "Data Customer", icon: icons.usersSub },
              { tab: "inventory", label: "Stok Barang", icon: icons.box },
            ],
          },
          {
            id: "adm_hr",
            label: "SDM Cabang",
            icon: icons.users,
            items: [
              { tab: "attendance", label: "Absensi Capster", icon: icons.clock },
              { tab: "reviews", label: "Penilaian Capster", icon: icons.star },
            ],
          },
          {
            id: "adm_finance",
            label: "Keuangan Cabang",
            icon: icons.finance,
            items: [
              { tab: "finance", label: "Laporan Keuangan", icon: icons.financeSub },
              { tab: "commissions", label: "Komisi Capster", icon: icons.percent },
              { tab: "kasbon", label: "Pengajuan Kasbon", icon: icons.wallet },
            ],
          },
        ]
      : [
          {
            id: "sup_ops",
            label: "Booking & Kasir",
            icon: icons.booking,
            items: [
              { tab: "bookings", label: "Booking Masuk", badge: pendingBookingBadge, icon: icons.calendar },
              { tab: "pos", label: "POS (Kasir Studio)", icon: icons.pos },
              { tab: "transactions", label: "Riwayat Transaksi", icon: icons.list },
            ],
          },
          {
            id: "sup_crm",
            label: "Pelanggan & Promo",
            icon: icons.users,
            items: [
              { tab: "customers", label: "Data Customer", icon: icons.usersSub },
              { tab: "promos", label: "Kode Promo & Voucher", icon: icons.tag },
            ],
          },
          {
            id: "sup_catalog",
            label: "Layanan & Produk",
            icon: icons.catalog,
            items: [
              { tab: "packages", label: "Paket Layanan", icon: icons.packages },
              { tab: "inventory", label: "Stok Barang", icon: icons.box },
            ],
          },
          {
            id: "sup_hr",
            label: "SDM & Capster",
            icon: icons.users,
            items: [
              { tab: "capsters", label: "Manajemen Capster", icon: icons.usersSub },
              { tab: "attendance", label: "Absensi Capster", icon: icons.clock },
              { tab: "reviews", label: "Penilaian Capster", icon: icons.star },
            ],
          },
          {
            id: "sup_finance",
            label: "Keuangan & Payroll",
            icon: icons.finance,
            items: [
              { tab: "finance", label: "Laporan Keuangan", icon: icons.financeSub },
              { tab: "commissions", label: "Komisi Capster", icon: icons.percent },
              { tab: "payroll", label: "Payroll & Rekap Gaji", icon: icons.doc },
              { tab: "kasbon", label: "Persetujuan Kasbon", icon: icons.wallet },
            ],
          },
          {
            id: "sup_system",
            label: "Pengaturan & Sistem",
            icon: icons.settings,
            items: [
              { tab: "general", label: "Pengaturan General", icon: icons.settingsSub },
              {
                tab: "diagnostics",
                label: "Monitoring Error",
                icon: icons.activity,
                onSelect: () => loadDiagnostics(),
              },
            ],
          },
        ];

  const roleSubtitle =
    user.role === "super_admin"
      ? "Super Admin"
      : user.role === "branch_admin"
      ? "Admin Panel"
      : "Capster Panel";

  return (
    <div className="h-screen overflow-hidden bg-slate-50 flex flex-col lg:flex-row text-slate-900 font-sans selection:bg-blue-600 selection:text-white">
      {/* =========================================================================
          SIDEBAR NAVIGATION (Desktop & Mobile Drawer)
      ========================================================================= */}
      {/* Mobile Backdrop */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] z-40 lg:hidden"
        />
      )}

      <aside
        className={`fixed lg:static top-0 left-0 h-screen flex-shrink-0 bg-white text-slate-700 border-r border-slate-200 z-50 flex flex-col overflow-hidden transition-all duration-300 ease-in-out ${
          isSidebarCollapsed ? "w-64 lg:w-20" : "w-64"
        } ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Fixed Top: Brand Header + Branch Switcher + MENU Label */}
        <div className="flex-shrink-0">
          {/* Studio Brand Header */}
          <div className={`h-16 px-4 border-b border-slate-100 flex items-center ${isSidebarCollapsed ? "lg:justify-center justify-between" : "justify-between"}`}>
            <Link href="/" className={`flex items-center gap-3 min-w-0 ${isSidebarCollapsed ? "lg:justify-center" : ""}`}>
              <div className="w-9 h-9 rounded-xl overflow-hidden border border-blue-200 relative flex-shrink-0 bg-blue-600">
                <Image
                  src="/images/monokromlogo.jpeg"
                  alt="Monokrom Hair Studio Logo"
                  fill
                  className="object-cover"
                />
              </div>
              <div className={`min-w-0 ${isSidebarCollapsed ? "lg:hidden" : ""}`}>
                <span className="text-sm font-bold tracking-tight block text-slate-900 truncate">
                  Monokrom
                </span>
                <span className="text-[11px] text-slate-500 block font-medium truncate">
                  {roleSubtitle}
                </span>
              </div>
            </Link>

            {/* Mobile Close Button */}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(false)}
              className="lg:hidden w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg font-medium text-lg cursor-pointer"
            >
              ×
            </button>
          </div>

          {/* Super Admin Quick Branch Switcher */}
          {user.role === "super_admin" && (
            <div className={`px-4 pt-4 ${isSidebarCollapsed ? "lg:hidden" : ""}`}>
              <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedBranch("all")}
                  className={`py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                    selectedBranch === "all"
                      ? "bg-blue-600 text-white font-semibold shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBranch("cabang1")}
                  className={`py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                    selectedBranch === "cabang1"
                      ? "bg-blue-600 text-white font-semibold shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Studio 1
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBranch("cabang2")}
                  className={`py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                    selectedBranch === "cabang2"
                      ? "bg-blue-600 text-white font-semibold shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Studio 2
                </button>
              </div>
            </div>
          )}

          {!isSidebarCollapsed && (
            <div className="px-6 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              MENU
            </div>
          )}
        </div>

        {/* Scrollable Middle: Navigation Menu Items Only */}
        <nav className={`flex-1 overflow-y-auto py-2 space-y-1.5 ${isSidebarCollapsed ? "lg:px-2 px-3" : "px-3"}`}>

            {/* Direct Dashboard Item for Super Admin & Branch Admin */}
            {user.role !== "capster" && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("dashboard");
                  setIsSidebarOpen(false);
                }}
                title={isSidebarCollapsed ? "Dashboard" : undefined}
                className={`w-full flex items-center ${
                  isSidebarCollapsed ? "lg:justify-center lg:px-2 gap-3 px-3" : "gap-3 px-3"
                } py-2.5 rounded-xl text-[13px] transition-colors text-left cursor-pointer ${
                  activeTab === "dashboard"
                    ? "bg-blue-50 text-blue-700 font-semibold"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
                }`}
              >
                <span className={activeTab === "dashboard" ? "text-blue-600" : "text-slate-400"}>
                  {icons.dashboard}
                </span>
                <span className={`${isSidebarCollapsed ? "lg:hidden" : ""}`}>Dashboard</span>
              </button>
            )}

            {/* Collapsible Accordion Menu Groups */}
            {sidebarGroups.map((group) => {
              const isGroupActive = group.items.some((item) => item.tab === activeTab);
              const isOpen = !collapsedCategories[group.id];

              return (
                <div key={group.id} className="space-y-1">
                  {!isSidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleCategory(group.id)}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between text-[13px] transition-colors cursor-pointer ${
                        isGroupActive
                          ? "bg-blue-50/80 text-blue-700 font-semibold"
                          : "text-slate-700 hover:bg-slate-50 hover:text-slate-950 font-medium"
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span className={isGroupActive ? "text-blue-600" : "text-slate-400"}>
                          {group.icon}
                        </span>
                        <span className="truncate">{group.label}</span>
                      </span>
                      <svg
                        className={`w-3.5 h-3.5 transition-transform duration-200 flex-shrink-0 ${
                          isGroupActive ? "text-blue-500" : "text-slate-400"
                        } ${
                          isOpen ? "rotate-180" : ""
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                  )}

                  {(isSidebarCollapsed || isOpen) && (
                    <div className={`${isSidebarCollapsed ? "space-y-1" : "pl-4 space-y-0.5"}`}>
                      {group.items.map((item) => {
                        const isItemActive = activeTab === item.tab;
                        return (
                          <button
                            key={item.tab}
                            type="button"
                            onClick={() => {
                              setActiveTab(item.tab);
                              setIsSidebarOpen(false);
                              item.onSelect?.();
                            }}
                            title={isSidebarCollapsed ? item.label : undefined}
                            className={`w-full flex items-center ${
                              isSidebarCollapsed ? "lg:justify-center lg:px-2" : "justify-between px-3"
                            } py-2 rounded-xl text-[13px] transition-colors text-left cursor-pointer ${
                              isItemActive
                                ? "bg-blue-50 text-blue-700 font-semibold"
                                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className={isItemActive ? "text-blue-600" : "text-slate-400"}>
                                {item.icon}
                              </span>
                              <span className={`truncate ${isSidebarCollapsed ? "lg:hidden" : ""}`}>
                                {item.label}
                              </span>
                            </span>
                            {typeof item.badge === "number" && item.badge > 0 && !isSidebarCollapsed && (
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-full ${
                                  isItemActive
                                    ? "bg-blue-600 text-white"
                                    : "bg-blue-100 text-blue-700"
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </nav>

        {/* Fixed Bottom: Logout */}
        <div className={`flex-shrink-0 p-3 border-t border-slate-200 bg-white ${isSidebarCollapsed ? "lg:px-2" : ""}`}>
          <button
            type="button"
            onClick={handleLogout}
            title={isSidebarCollapsed ? "Sign Out" : undefined}
            className={`w-full flex items-center ${
              isSidebarCollapsed ? "lg:justify-center px-2" : "gap-3 px-3"
            } py-2.5 rounded-xl text-[13px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer`}
          >
            <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            <span className={`${isSidebarCollapsed ? "lg:hidden" : ""}`}>Sign Out</span>
          </button>
          {!isSidebarCollapsed && (
            <Link
              href="/"
              className="mt-1 flex items-center gap-3 px-3 py-1.5 text-[11px] text-slate-400 hover:text-slate-700 transition-colors"
            >
              <span>← Kembali ke Beranda</span>
            </Link>
          )}
        </div>
      </aside>

      {/* =========================================================================
          MAIN CONTENT AREA
      ========================================================================= */}
      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden bg-slate-50">
        {/* Top Header Bar */}
        <header className="h-16 flex-shrink-0 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between z-30">
          <div className="flex items-center gap-3">
            {/* Mobile Hamburger */}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              aria-label="Buka Menu"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            {/* Desktop Sidebar Collapse Toggle (Hamburger style matching Desaka) */}
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              title={isSidebarCollapsed ? "Perluas Sidebar" : "Kecilkan Sidebar"}
              className="hidden lg:flex p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <div className="hidden sm:block">
              <h2 className="text-sm font-bold text-slate-900 leading-tight">
                {activeTab === "dashboard" && "Dashboard Ringkasan Operasional"}
                {activeTab === "bookings" && (user.role === "capster" ? "Jadwal Reservasi Booking Pribadi" : "Jadwal & Reservasi Booking Masuk")}
                {activeTab === "pos" && "Point of Sale (Kasir Studio)"}
                {activeTab === "transactions" && "Riwayat Transaksi & Struk Kasir"}
                {activeTab === "commissions" && (user.role === "capster" ? "Rekap Perolehan Komisi Layanan & Produk" : "Performa & Komisi Seluruh Capster")}
                {activeTab === "payroll" && (user.role === "capster" ? "Rincian Slip Gaji & Take Home Pay" : "Laporan Payroll Gaji & Komisi Capster")}
                {activeTab === "promos" && "Manajemen Kode Promo & Diskon Voucher"}
                {activeTab === "capsters" && "Manajemen Akun & ID Capster Resmi"}
                {activeTab === "packages" && "Manajemen Paket Layanan Studio"}
                {activeTab === "customers" && "Manajemen Customer & Kartu Loyalty"}
                {activeTab === "general" && "Pengaturan General & Jadwal Operasional"}
                {activeTab === "diagnostics" && "Monitoring Error & Diagnostik POS"}
                {activeTab === "reviews" && (user.role === "capster" ? "Penilaian & Ulasan Pelanggan Saya" : "Rekapitulasi Penilaian Kinerja Seluruh Capster")}
                {activeTab === "finance" && "Laporan Keuangan & Omset Cabang"}
                {activeTab === "attendance" && "Data Presensi & Kehadiran Capster"}
                {activeTab === "inventory" && "Manajemen Stok Barang & Produk"}
                {activeTab === "kasbon" && (user.role === "capster" ? "Pengajuan & Status Kasbon Pribadi" : "Sistem Persetujuan Kasbon Capster")}
              </h2>
              <p className="text-[11px] text-slate-500">
                Monokrom Hair Studio Karawang • {user.branchName}
              </p>
            </div>
          </div>

          {/* Notification Bell & User Profile Badge */}
          <div className="flex items-center gap-3 relative">
            {user.role !== "capster" && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsNotifOpen((prev) => !prev)}
                  title="Notifikasi Operasional"
                  className="relative w-9 h-9 rounded-xl bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-center border border-slate-200 cursor-pointer transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                    />
                  </svg>
                  {totalNotifCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center ring-2 ring-white">
                      {totalNotifCount > 99 ? "99+" : totalNotifCount}
                    </span>
                  )}
                </button>

                {isNotifOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setIsNotifOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-lg z-50 overflow-hidden">
                      <div className="px-4 py-3 bg-blue-600 text-white flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-semibold uppercase tracking-wider">
                            Pusat Notifikasi ({totalNotifCount})
                          </h4>
                          <p className="text-[10px] text-blue-100">
                            Booking, Kasbon &amp; Keterlambatan Capster
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsNotifOpen(false)}
                          className="text-blue-100 hover:text-white text-sm font-bold w-6 h-6 flex items-center justify-center rounded cursor-pointer"
                        >
                          ×
                        </button>
                      </div>

                      <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                        {totalNotifCount === 0 ? (
                          <div className="p-6 text-center text-xs text-slate-500">
                            Semua aman! Tidak ada booking menunggu, kasbon pending, atau keterlambatan hari ini.
                          </div>
                        ) : (
                          <>
                            {pendingBookingNotifs.map((b) => (
                              <button
                                key={`notif-bk-${b.id}`}
                                type="button"
                                onClick={() => {
                                  setActiveTab("bookings");
                                  setIsNotifOpen(false);
                                }}
                                className="w-full text-left px-4 py-3 hover:bg-blue-50/50 transition-colors flex items-start gap-2.5 cursor-pointer"
                              >
                                <span className="mt-1.5 w-2 h-2 rounded-full bg-blue-600 flex-shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                                      Booking Baru
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      {b.branchId === "cabang1" ? "Studio 1" : "Studio 2"}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-slate-900 truncate">
                                    {b.customerName} — {b.serviceName}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    Jadwal: {b.bookingDate} • {b.bookingTime} WIB
                                  </p>
                                </div>
                              </button>
                            ))}

                            {pendingKasbonNotifs.map((k) => (
                              <button
                                key={`notif-kb-${k.id}`}
                                type="button"
                                onClick={() => {
                                  setActiveTab("kasbon");
                                  setIsNotifOpen(false);
                                }}
                                className="w-full text-left px-4 py-3 hover:bg-blue-50/50 transition-colors flex items-start gap-2.5 cursor-pointer"
                              >
                                <span className="mt-1.5 w-2 h-2 rounded-full bg-blue-500 flex-shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                                      Pengajuan Kasbon
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      {k.branchId === "cabang1" ? "Studio 1" : "Studio 2"}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-slate-900 truncate">
                                    {k.capsterName} — Rp {k.nominal.toLocaleString("id-ID")}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {k.reason} ({k.date})
                                  </p>
                                </div>
                              </button>
                            ))}

                            {lateTodayNotifs.map((a) => (
                              <button
                                key={`notif-att-${a.id}`}
                                type="button"
                                onClick={() => {
                                  setActiveTab("attendance");
                                  setIsNotifOpen(false);
                                }}
                                className="w-full text-left px-4 py-3 hover:bg-rose-50/50 transition-colors flex items-start gap-2.5 cursor-pointer"
                              >
                                <span className="mt-1.5 w-2 h-2 rounded-full bg-rose-500 flex-shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
                                      Capster Terlambat
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      {a.branchId === "cabang1" ? "Studio 1" : "Studio 2"}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-slate-900 truncate">
                                    {a.capsterName} ({a.capsterId})
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    Masuk pukul {a.clockIn} WIB ({a.date})
                                  </p>
                                </div>
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center gap-2.5 pl-2">
              <div className="w-9 h-9 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-semibold text-xs flex items-center justify-center">
                {user.name.charAt(0)}
              </div>
              <div className="text-left hidden sm:block">
                <span className="text-xs font-semibold block text-slate-900 leading-tight">
                  {user.name}
                </span>
                <span className="text-[11px] text-slate-500 block">
                  {user.role === "super_admin" ? "Super Admin" : user.role === "branch_admin" ? "Admin Cabang" : "Capster"}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Dashboard Content Body */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl w-full mx-auto">
          {/* =========================================================================
              ALARM BOOKING MASUK (BERULANG SAMPAI DI-ACC)
          ========================================================================= */}
          {user.role !== "capster" && pendingBookingsCount > 0 && (
            <div className="mb-6 p-4 bg-blue-50/80 rounded-2xl border border-blue-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping flex-shrink-0" />
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900">
                    Booking Baru Masuk ({pendingBookingsCount} Menunggu ACC)
                  </h4>
                  <p className="text-xs text-blue-700 mt-0.5">
                    Suara notifikasi akan terus berulang sampai seluruh booking berstatus &ldquo;Menunggu&rdquo; dikonfirmasi (ACC).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playOrderChime();
                    showToast("Suara notifikasi diaktifkan!");
                  }}
                  className="px-3.5 py-2 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-xl text-xs font-medium cursor-pointer transition-colors"
                >
                  Aktifkan / Tes Suara
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("bookings")}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs transition-colors"
                >
                  Lihat &amp; ACC Sekarang
                </button>
              </div>
            </div>
          )}
          {(!isOnline || offlineQueueCount > 0) && (
            <div
              className={`mb-5 p-3.5 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs ${
                !isOnline
                  ? "bg-amber-50 border-amber-300 text-amber-950"
                  : "bg-blue-50 border-blue-200 text-blue-950"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                    !isOnline ? "bg-amber-500 animate-pulse" : "bg-blue-600 animate-pulse"
                  }`}
                />
                <span>
                  {!isOnline ? (
                    <>
                      <strong>Mode Offline Aktif:</strong> Transaksi POS, absensi, dan booking tetap bisa digunakan dan disimpan di perangkat
                      {offlineQueueCount > 0 ? ` (${offlineQueueCount} data menunggu internet).` : "."}
                    </>
                  ) : (
                    <>
                      <strong>Koneksi Tersambung:</strong> {offlineQueueCount} data offline siap dikirim ke database.
                    </>
                  )}
                </span>
              </div>
              {isOnline && offlineQueueCount > 0 && (
                <button
                  type="button"
                  disabled={isSyncingOffline}
                  onClick={() => syncOfflineQueueNow(false)}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-50 flex-shrink-0"
                >
                  {isSyncingOffline ? "Menyinkronkan..." : "Sinkronkan Sekarang"}
                </button>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB 1: DASHBOARD OVERVIEW
          ========================================================================= */}
          {activeTab === "dashboard" && (
            <div className="space-y-6">
              {/* Branch Banner Status for Super Admin */}
              {user.role === "super_admin" && (
                <div className="p-4 bg-blue-50/80 border border-blue-200 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-blue-900">
                  <div className="flex items-center gap-2">
                    
                    <span>
                      Mode <strong>Super Admin</strong> aktif: Anda memiliki otorisasi penuh untuk memantau omset kedua cabang dan menyetujui pengajuan kasbon.
                    </span>
                  </div>
                  <span className="text-[11px] bg-zinc-200 border border-zinc-300 text-zinc-800 px-2.5 py-1 rounded-xl font-bold">
                    Akses Multi-Cabang
                  </span>
                </div>
              )}

              {/* KPI Stat Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL OMSET HARI INI
                  </span>
                  <div className="text-2xl font-bold tracking-tight text-neutral-900 mt-2 font-serif">
                    Rp {currentIncome.toLocaleString("id-ID")}
                  </div>
                  <span className={`text-[11px] font-semibold flex items-center gap-1 mt-1 ${
                    incomeGrowthPct === null
                      ? "text-neutral-500"
                      : incomeGrowthPct >= 0
                      ? "text-emerald-600"
                      : "text-rose-600"
                  }`}>
                    {incomeGrowthPct === null ? (
                      <span className="font-normal">
                        {todayPaidTransactions.filter((t) => (effectiveBranch === "all" ? true : t.branchId === effectiveBranch)).length} transaksi lunas hari ini
                      </span>
                    ) : (
                      <>
                        <span>{incomeGrowthPct >= 0 ? `↑ +${incomeGrowthPct}%` : `↓ ${incomeGrowthPct}%`}</span>
                        <span className="text-neutral-400 font-normal">dari hari kemarin</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    PELANGGAN DILAYANI
                  </span>
                  <div className="text-2xl font-bold tracking-tight text-neutral-900 mt-2 font-serif">
                    {currentCustomers} Orang
                  </div>
                  <span className="text-[11px] text-neutral-500 mt-1 block">
                    {selectedBranch === "all" ? "Gabungan 2 Cabang Studio" : `Cabang ${user.branchName}`}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    CAPSTER BERTUGAS
                  </span>
                  <div className="text-2xl font-bold tracking-tight text-neutral-900 mt-2 font-serif">
                    {registeredCapsters.filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch)).length} Capster
                  </div>
                  <span className="text-[11px] text-neutral-500 font-semibold flex items-center gap-1 mt-1">
                    <span className={`w-2 h-2 rounded-full ${registeredCapsters.filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch)).length > 0 ? "bg-emerald-500" : "bg-neutral-300"}`} />
                    <span>
                      {registeredCapsters.filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch)).length > 0
                        ? "Capster Terdaftar Aktif"
                        : "Belum Ada Capster Terdaftar"}
                    </span>
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    STATUS KASBON BERJALAN
                  </span>
                  <div className="text-2xl font-bold tracking-tight text-neutral-900 mt-2 font-serif">
                    Rp {filteredKasbon.filter((k) => k.status === "Disetujui").reduce((s, k) => s + k.nominal, 0).toLocaleString("id-ID")}
                  </div>
                  <span className="text-[11px] text-neutral-500 mt-1 block">
                    {filteredKasbon.filter((k) => k.status === "Menunggu").length} pengajuan menunggu approval
                  </span>
                </div>
              </div>

              {/* Cross Branch Comparison (Visible for Super Admin when "all" selected) */}
              {user.role === "super_admin" && selectedBranch === "all" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Studio 1 Box */}
                  <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider font-bold text-neutral-400">CABANG 1</span>
                        <h3 className="font-serif text-lg font-bold text-neutral-900 mt-0.5">Syeh Quro, Karawang</h3>
                      </div>
                      <span className="text-xs font-bold text-emerald-600 bg-zinc-100 px-2.5 py-1 rounded-xl border border-zinc-200">
                        Rp {incomeC1.toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 mt-4 text-center">
                      <div className="p-3 bg-neutral-50 rounded-xl">
                        <span className="text-[10px] text-neutral-500 block">Pelanggan</span>
                        <strong className="text-sm text-neutral-900">{customersC1}</strong>
                      </div>
                      <div className="p-3 bg-neutral-50 rounded-xl">
                        <span className="text-[10px] text-neutral-500 block">Capster</span>
                        <strong className="text-sm text-neutral-900">
                          {registeredCapsters.filter((c) => c.branchId === "cabang1").length} Orang
                        </strong>
                      </div>
                      <div className="p-3 bg-neutral-50 rounded-xl">
                        <span className="text-[10px] text-neutral-500 block">Antrean</span>
                        <strong className="text-sm text-neutral-900">
                          {bookings.filter((b) => b.branchId === "cabang1" && (b.status === "Menunggu" || b.status === "Terkonfirmasi" || b.status === "Sedang Dilayani")).length} Aktif
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Studio 2 Box */}
                  <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider font-bold text-neutral-400">CABANG 2</span>
                        <h3 className="font-serif text-lg font-bold text-neutral-900 mt-0.5">Telukjambe, Karawang</h3>
                      </div>
                      <span className="text-xs font-bold text-emerald-600 bg-zinc-100 px-2.5 py-1 rounded-xl border border-zinc-200">
                        Rp {incomeC2.toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 mt-4 text-center">
                      <div className="p-3 bg-neutral-50 rounded-xl">
                        <span className="text-[10px] text-neutral-500 block">Pelanggan</span>
                        <strong className="text-sm text-neutral-900">{customersC2}</strong>
                      </div>
                      <div className="p-3 bg-neutral-50 rounded-xl">
                        <span className="text-[10px] text-neutral-500 block">Capster</span>
                        <strong className="text-sm text-neutral-900">
                          {registeredCapsters.filter((c) => c.branchId === "cabang2").length} Orang
                        </strong>
                      </div>
                      <div className="p-3 bg-neutral-50 rounded-xl">
                        <span className="text-[10px] text-neutral-500 block">Antrean</span>
                        <strong className="text-sm text-neutral-900">
                          {bookings.filter((b) => b.branchId === "cabang2" && (b.status === "Menunggu" || b.status === "Terkonfirmasi" || b.status === "Sedang Dilayani")).length} Aktif
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Live Queue & Quick POS Trigger */}
              <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-serif text-base font-bold text-neutral-900">Antrean &amp; Sesi Potong Berjalan</h3>
                    <p className="text-xs text-neutral-500">Pelanggan yang saat ini sedang dilayani di kursi studio</p>
                  </div>
                  {user.role === "branch_admin" && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("pos")}
                      className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-xl hover:bg-blue-700 transition-colors cursor-pointer"
                    >
                      + Buka Kasir POS
                    </button>
                  )}
                </div>

                {registeredCapsters.filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch)).length === 0 ? (
                  <div className="p-6 text-center bg-neutral-50 border border-dashed border-neutral-200 rounded-xl text-xs text-neutral-500">
                    Belum ada capster atau antrean sesi potong berjalan saat ini.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {registeredCapsters
                      .filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch))
                      .map((cap, idx) => {
                        const activeBkg = bookings.find(
                          (b) =>
                            normalizeCapsterName(b.capsterName) === normalizeCapsterName(cap.name) &&
                            b.status === "Sedang Dilayani"
                        );
                        return (
                          <div key={cap.id} className="p-4 border border-zinc-200 rounded-2xl bg-white">
                            <div className="flex items-center justify-between text-xs mb-2">
                              <span className="font-bold text-neutral-900">
                                Kursi {idx + 1} — {cap.name.split(" ")[0]}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                  activeBkg
                                    ? "bg-zinc-200 text-zinc-800"
                                    : "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                }`}
                              >
                                {activeBkg ? "Sedang Cukur" : "Tersedia"}
                              </span>
                            </div>
                            <p className={`text-xs font-semibold ${activeBkg ? "text-neutral-800" : "text-neutral-400"}`}>
                              {activeBkg ? `${activeBkg.customerName} (${activeBkg.serviceName})` : "Siap Melayani Pelanggan Baru"}
                            </p>
                            <span className="text-[11px] text-neutral-400 mt-1 block">
                              {activeBkg ? `Mulai: ${activeBkg.bookingTime}` : "Belum ada pelanggan di kursi"}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB: BOOKING YANG MASUK (JADWAL RESERVASI CABANG & SUPER ADMIN)
          ========================================================================= */}
          {activeTab === "bookings" && (
            <div className="space-y-6">
              {/* Header & Action Bar */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    
                    <h3 className="font-serif text-lg font-bold text-neutral-900">
                      {user.role === "capster" ? "Jadwal Reservasi Pelanggan Saya" : "Jadwal Reservasi & Booking Masuk"}
                    </h3>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider ${
                        user.role === "super_admin"
                          ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                          : "bg-zinc-100 text-zinc-700 border border-zinc-200"
                      }`}
                    >
                      {user.role === "super_admin" ? "Semua Cabang (Super Admin)" : user.branchName}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    {user.role === "super_admin"
                      ? "Monitoring seluruh reservasi customer dari Studio 1 Syeh Quro dan Studio 2 Telukjambe agar tidak tertumpuk."
                      : user.role === "capster"
                      ? `Halo ${user.name}, Anda dapat memantau jadwal pelanggan yang memesan khusus kepada Anda dari perangkat HP/laptop pribadi Anda.`
                      : `Daftar reservasi customer khusus ${user.branchName}. Pastikan jam slot capster tidak bentrok.`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {user.role === "capster" && (
                    <div className="flex bg-neutral-100 p-1 rounded-xl border border-zinc-200 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setCapsterBookingViewMode("my")}
                        className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                          capsterBookingViewMode === "my"
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-neutral-600 hover:text-neutral-900"
                        }`}
                      >
                        Booking Saya ({bookings.filter((b) => b.branchId === user.branch && normalizeCapsterName(b.capsterName) === normalizeCapsterName(user.name)).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCapsterBookingViewMode("all")}
                        className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                          capsterBookingViewMode === "all"
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-neutral-600 hover:text-neutral-900"
                        }`}
                      >
                        Semua di Cabang
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsAddBookingOpen(true)}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] transition-all flex items-center gap-2 shadow-xs cursor-pointer"
                  >
                    <span>+ Tambah Booking Manual</span>
                  </button>
                </div>
              </div>

              {/* Anti-Clash Warning Bar if there is collision */}
              {filteredBookings.some((b) => isSlotClashing(b)) && (
                <div className="p-4 bg-zinc-100 border border-zinc-200 text-zinc-800 rounded-xl text-xs flex items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-2.5">
                    
                    <div>
                      <strong className="block text-amber-900">PERINGATAN: Terdapat Jam Booking yang Bertumpuk (Bentrok)!</strong>
                      <span className="text-[11px] text-amber-800">
                        Ada pelanggan yang memesan capster dan jam yang sama. Harap tinjau kartu booking bertanda merah/kuning untuk mengatur ulang jadwal.
                      </span>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-zinc-200 text-zinc-900 rounded-xl font-bold text-[10px] uppercase">
                    Periksa Jadwal
                  </span>
                </div>
              )}

              {/* KPI Metrics for Bookings */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL RESERVASI
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-2 font-serif">
                    {filteredBookings.length} Customer
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    {effectiveBranch === "all" ? "Kedua Cabang Studio" : user.branchName}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-amber-600 block">
                    MENUNGGU KONFIRMASI
                  </span>
                  <div className="text-2xl font-bold text-amber-700 mt-2 font-serif">
                    {filteredBookings.filter((b) => b.status === "Menunggu").length} Antrean
                  </div>
                  <span className="text-xs text-amber-800 mt-1 block">
                    Perlu dikonfirmasi via WhatsApp
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-emerald-600 block">
                    TERKONFIRMASI (SIAP DATANG)
                  </span>
                  <div className="text-2xl font-bold text-emerald-700 mt-2 font-serif">
                    {filteredBookings.filter((b) => b.status === "Terkonfirmasi").length} Jadwal
                  </div>
                  <span className="text-xs text-emerald-700 mt-1 block">
                    Slot kursi telah dialokasikan
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-blue-600 block">
                    SEDANG DICUKUR / DILAYANI
                  </span>
                  <div className="text-2xl font-bold text-blue-700 mt-2 font-serif">
                    {filteredBookings.filter((b) => b.status === "Sedang Dilayani").length} Kursi
                  </div>
                  <span className="text-xs text-blue-700 mt-1 block">
                    Sesi berjalan di studio
                  </span>
                </div>
              </div>

              {/* Booking View Mode Switcher (Daftar vs Monitor Slot Jam) */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex bg-white p-1 rounded-xl border border-zinc-200 shadow-xs text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setBookingViewMode("list")}
                    className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                      bookingViewMode === "list"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Daftar Booking ({filteredBookings.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingViewMode("slots")}
                    className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                      bookingViewMode === "slots"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Monitor Slot Jam
                  </button>
                </div>
              </div>

              {/* Time Slots Visualization / Anti-Bertumpuk Grid */}
              {bookingViewMode === "slots" && (
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div className="flex items-center justify-between pb-3 border-b border-neutral-100 mb-3">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-neutral-900">
                      Monitor Alokasi Slot Jam (Anti-Bertumpuk)
                    </h4>
                    <p className="text-[11px] text-neutral-500">
                      Visualisasi pembagian waktu sesi potong hari ini (10:00 - 20:00 WIB)
                    </p>
                  </div>
                  <span className="text-[11px] bg-neutral-100 px-2 py-1 rounded-xl text-neutral-600 font-semibold">
                    Kapasitas: 3 Kursi per Cabang
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                  {[
                    "10:00 WIB",
                    "11:00 WIB",
                    "12:00 WIB",
                    "13:00 WIB",
                    "14:00 WIB",
                    "15:00 WIB",
                    "16:00 WIB",
                    "17:00 WIB",
                  ].map((slot) => {
                    const matched = filteredBookings.filter(
                      (b) =>
                        b.status !== "Dibatalkan" &&
                        b.bookingTime.replace(/\s+/g, "").toLowerCase().includes(slot.slice(0, 5))
                    );
                    const isBusy = matched.length > 0;
                    const isClash = matched.length > 1;

                    return (
                      <div
                        key={slot}
                        className={`p-2.5 rounded-xl border text-center transition-all ${
                          isClash
                            ? "bg-zinc-100 border-zinc-300 text-zinc-900"
                            : isBusy
                            ? "bg-zinc-100 border-zinc-200 text-zinc-800"
                            : "bg-neutral-50 border-neutral-200 text-neutral-600"
                        }`}
                      >
                        <span className="text-xs font-bold block">{slot.slice(0, 5)}</span>
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider block mt-1 ${
                            isClash
                              ? "text-rose-700 font-extrabold"
                              : isBusy
                              ? "text-amber-800"
                              : "text-emerald-600"
                          }`}
                        >
                          {isClash
                            ? `Bentrok (${matched.length})`
                            : isBusy
                            ? `${matched.length} Booking`
                            : "Tersedia"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Filter & Search Bar */}
              <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  {/* Search Input */}
                  <div className="relative flex-1">
                    <span className="absolute inset-y-0 left-3 flex items-center text-neutral-400 text-sm">
                      <svg className="w-4 h-4 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                    </span>
                    <input
                      type="text"
                      value={bookingSearchQuery}
                      onChange={(e) => setBookingSearchQuery(e.target.value)}
                      placeholder="Cari nama customer, no WhatsApp, layanan, atau capster..."
                      className="w-full pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 transition-all bg-neutral-50/50"
                    />
                    {bookingSearchQuery && (
                      <button
                        onClick={() => setBookingSearchQuery("")}
                        className="absolute inset-y-0 right-3 flex items-center text-neutral-400 hover:text-neutral-700 text-xs cursor-pointer"
                      >
                        
                      </button>
                    )}
                  </div>

                  {/* Status Filter Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                    <span className="text-[10px] uppercase font-bold text-neutral-400 mr-1 flex-shrink-0">
                      Status:
                    </span>
                    {(["all", "Menunggu", "Terkonfirmasi", "Sedang Dilayani", "Selesai", "Dibatalkan"] as const).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setBookingFilterStatus(st)}
                          className={`px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] transition-all cursor-pointer flex-shrink-0 ${
                            bookingFilterStatus === st
                              ? "bg-blue-600 text-white shadow-xs"
                              : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                          }`}
                        >
                          {st === "all" ? "Semua" : st}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Super Admin Quick Branch Filter Pills */}
                {user.role === "super_admin" && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100 text-xs">
                    <span className="text-[10px] uppercase font-bold text-neutral-400">
                      Filter Cabang:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedBranch("all")}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedBranch === "all"
                          ? "bg-blue-600 text-white font-semibold shadow-xs"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                      }`}
                    >
                      Semua Cabang ({bookings.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBranch("cabang1")}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedBranch === "cabang1"
                          ? "bg-blue-600 text-white font-semibold shadow-xs"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                      }`}
                    >
                      Studio 1 — Syeh Quro ({bookings.filter((b) => b.branchId === "cabang1").length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBranch("cabang2")}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedBranch === "cabang2"
                          ? "bg-blue-600 text-white font-semibold shadow-xs"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                      }`}
                    >
                      Studio 2 — Telukjambe ({bookings.filter((b) => b.branchId === "cabang2").length})
                    </button>
                  </div>
                )}
              </div>

              {/* Bookings Table */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-neutral-900">
                      Daftar Reservasi Booking Pelanggan
                    </h4>
                    <span className="text-[11px] text-neutral-500">
                      Menampilkan {filteredBookings.length} booking reservasi
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">ID &amp; Waktu</th>
                        <th className="p-3.5">Pelanggan</th>
                        <th className="p-3.5">Layanan</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {filteredBookings.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-neutral-400 text-xs">
                            Tidak ada data booking yang cocok dengan filter.
                          </td>
                        </tr>
                      ) : (
                        filteredBookings.map((bkg) => {
                          const clashing = isSlotClashing(bkg);
                          return (
                            <tr
                              key={bkg.id}
                              className={`transition-colors hover:bg-neutral-50/70 ${
                                clashing ? "bg-zinc-50" : ""
                              }`}
                            >
                              <td className="p-3.5 whitespace-nowrap">
                                <span className="font-mono font-bold text-neutral-950 block">{bkg.id}</span>
                                <span className="text-[11px] font-bold text-neutral-800 block">{bkg.bookingTime}</span>
                                <span className="text-[10px] text-neutral-500 block">{bkg.bookingDate}</span>
                              </td>
                              <td className="p-3.5">
                                <span className="font-bold text-neutral-950 block">{bkg.customerName}</span>
                                {user.role === "super_admin" && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 bg-neutral-100 border border-neutral-950 text-[9px] font-bold uppercase text-neutral-800">
                                    {bkg.branchId === "cabang1" ? "Studio 1" : "Studio 2"}
                                  </span>
                                )}
                              </td>
                              <td className="p-3.5 font-medium text-neutral-800 max-w-[200px] truncate">
                                {bkg.serviceName}
                              </td>
                              <td className="p-3.5 whitespace-nowrap">
                                <span
                                  className={`px-2.5 py-0.5 rounded-xl border border-neutral-950 text-[10px] font-bold uppercase ${
                                    bkg.status === "Terkonfirmasi"
                                      ? "bg-zinc-900 text-white"
                                      : bkg.status === "Menunggu"
                                      ? "bg-zinc-200 text-zinc-900"
                                      : bkg.status === "Sedang Dilayani"
                                      ? "bg-zinc-100 text-zinc-800"
                                      : bkg.status === "Selesai"
                                      ? "bg-neutral-100 text-neutral-800"
                                      : "bg-zinc-200 text-zinc-900"
                                  }`}
                                >
                                  {bkg.status}
                                </span>
                              </td>
                              <td className="p-3.5 text-right whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedBookingDetail(bkg)}
                                    className="px-2.5 py-1 bg-white hover:bg-neutral-100 text-neutral-950 border border-zinc-200 rounded-xl text-[10px] font-extrabold uppercase cursor-pointer shadow-xs"
                                  >
                                    Detail
                                  </button>

                                  {bkg.status === "Menunggu" && (
                                    <button
                                      type="button"
                                      onClick={() => updateBookingStatus(bkg.id, "Terkonfirmasi")}
                                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white border border-zinc-200 rounded-xl text-[10px] font-extrabold uppercase cursor-pointer shadow-xs"
                                    >
                                      ACC
                                    </button>
                                  )}

                                  {bkg.status === "Terkonfirmasi" && (
                                    <button
                                      type="button"
                                      onClick={() => updateBookingStatus(bkg.id, "Sedang Dilayani", bkg)}
                                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white border border-blue-600 rounded-xl text-[10px] font-extrabold uppercase cursor-pointer shadow-xs"
                                    >
                                      Layani
                                    </button>
                                  )}

                                  {bkg.status === "Sedang Dilayani" && (
                                    <button
                                      type="button"
                                      onClick={() => updateBookingStatus(bkg.id, "Selesai")}
                                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white border border-blue-600 rounded-xl text-[10px] font-extrabold uppercase cursor-pointer"
                                    >
                                      Selesai
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
          {activeTab === "pos" && posErrorState && (
            <div className="max-w-md mx-auto bg-white rounded-xl border border-zinc-200 shadow-sm p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 bg-zinc-200 text-zinc-900 border border-zinc-300 rounded-xl text-[10px] font-mono font-bold">
                  {posErrorState.code}
                </span>
                <span className="text-[10px] font-mono text-neutral-500">{posErrorState.errorId}</span>
              </div>
              <h3 className="font-serif text-lg font-bold text-neutral-950">{posErrorState.title}</h3>
              <p className="text-xs text-neutral-600 leading-relaxed">{posErrorState.message}</p>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPosErrorState(null);
                    setPosMountedReady(false);
                    refreshWorkspaceFromDb();
                  }}
                  className="py-2.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold cursor-pointer"
                >
                  Coba Muat Ulang
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const txt = `Monokrom POS Error\nID: ${posErrorState.errorId}\nKode: ${posErrorState.code}\nCabang: ${user.branchName}`;
                    navigator.clipboard?.writeText(txt).then(() => {
                      setDiagCopied(true);
                      setTimeout(() => setDiagCopied(false), 2500);
                    }).catch(() => {});
                  }}
                  className="py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-900 rounded-xl border border-zinc-200 text-xs font-bold cursor-pointer"
                >
                  {diagCopied ? "Laporan Disalin" : "Salin Laporan"}
                </button>
              </div>
            </div>
          )}

          {activeTab === "pos" && !posErrorState && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Catalogue (7 Cols) */}
              <div className="lg:col-span-7 space-y-5">
                {/* POS Category Filter Pills (Tablet-friendly, prevents vertical stacking) */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 bg-white p-2 rounded-2xl border border-zinc-200/80 shadow-sm">
                  {(
                    [
                      { id: "all", label: "Semua" },
                      { id: "service", label: "Potong & Perawatan" },
                      { id: "coloring", label: "Coloring & Bleaching" },
                      { id: "addon", label: "Add-On" },
                      { id: "product", label: "Produk Retail" },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPosCatalogTab(cat.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex-shrink-0 ${
                        posCatalogTab === cat.id
                          ? "bg-blue-600 text-white shadow-xs"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {posSuccessMsg && (
                  <div className="p-4 bg-zinc-100 border border-zinc-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center justify-between">
                    <span> {posSuccessMsg}</span>
                    <button onClick={() => setPosSuccessMsg("")} className="text-emerald-950"></button>
                  </div>
                )}

                {/* Services Section */}
                {(posCatalogTab === "all" || posCatalogTab === "service") && (
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <h3 className="font-serif text-base font-bold text-neutral-900 mb-4">
                    Katalog Layanan Potong &amp; Perawatan
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {packageList.filter((srv) => !String(srv.id || "").startsWith("ADD-") && String(srv.duration || "").toLowerCase() !== "add-on").length === 0 ? (
                      <div className="sm:col-span-3 p-6 text-center bg-neutral-50 border border-dashed border-neutral-200 rounded-xl text-xs text-neutral-500">
                        Belum ada paket layanan. Tambahkan paket di menu Manajemen Paket agar tampil di POS.
                      </div>
                    ) : (
                      sortPackagesList(
                        packageList.filter(
                          (srv) =>
                            !String(srv.id || "").startsWith("ADD-") &&
                            String(srv.duration || "").toLowerCase() !== "add-on" &&
                            !isColoringPackage(srv.name) &&
                            ((srv.branchId || "all") === "all" || srv.branchId === activePosBranch)
                        )
                      )
                        .map((srv) => {
                          const selectedQty = cart.filter((c) => c.id === srv.id).length;
                          const isSelected = selectedQty > 0;
                          return (
                            <button
                              key={srv.id}
                              type="button"
                              onClick={() =>
                                addToCart({
                                  id: srv.id,
                                  name: srv.name,
                                  price: srv.price,
                                  type: "service",
                                })
                              }
                              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between group ${
                                isSelected
                                  ? "border-2 border-blue-600 bg-blue-50/70 shadow-sm"
                                  : "border border-zinc-200 hover:border-blue-400 hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className={`text-sm font-bold ${isSelected ? "text-blue-900" : "text-slate-900"}`}>
                                  {srv.name}
                                </span>
                                {isSelected && (
                                  <span className="px-2 py-0.5 bg-blue-600 text-white rounded-lg text-[10px] font-bold flex-shrink-0">
                                    {selectedQty}x
                                  </span>
                                )}
                              </div>
                              <div className={`mt-3 flex items-center justify-between pt-2 border-t ${isSelected ? "border-blue-200/70" : "border-neutral-100"}`}>
                                <span className={`text-xs font-bold ${isSelected ? "text-blue-800" : "text-neutral-900"}`}>
                                  Rp {srv.price.toLocaleString("id-ID")}
                                </span>
                                <span className={`text-[11px] font-bold uppercase tracking-wider ${isSelected ? "text-blue-600" : "text-slate-600 underline"}`}>
                                  {isSelected ? "+ Tambah Lagi" : "+ Tambah"}
                                </span>
                              </div>
                            </button>
                          );
                        })
                    )}
                  </div>
                </div>
                )}

                {/* Coloring & Bleaching Section */}
                {(posCatalogTab === "all" || posCatalogTab === "coloring") &&
                  packageList.some(
                    (srv) =>
                      !String(srv.id || "").startsWith("ADD-") &&
                      String(srv.duration || "").toLowerCase() !== "add-on" &&
                      isColoringPackage(srv.name) &&
                      ((srv.branchId || "all") === "all" || srv.branchId === activePosBranch)
                  ) && (
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="font-serif text-base font-bold text-neutral-900">
                          Katalog Coloring &amp; Bleaching
                        </h3>
                        <p className="text-[11px] text-neutral-500">
                          Layanan pewarnaan rambut, highlight, dan bleaching.
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-xl text-[10px] font-bold uppercase tracking-wider">
                        Coloring
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                      {sortPackagesList(
                        packageList.filter(
                          (srv) =>
                            !String(srv.id || "").startsWith("ADD-") &&
                            String(srv.duration || "").toLowerCase() !== "add-on" &&
                            isColoringPackage(srv.name) &&
                            ((srv.branchId || "all") === "all" || srv.branchId === activePosBranch)
                        )
                      ).map((srv) => {
                        const selectedQty = cart.filter((c) => c.id === srv.id).length;
                        const isSelected = selectedQty > 0;
                        return (
                          <button
                            key={srv.id}
                            type="button"
                            onClick={() =>
                              addToCart({
                                id: srv.id,
                                name: srv.name,
                                price: srv.price,
                                type: "service",
                              })
                            }
                            className={`p-3.5 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between group ${
                              isSelected
                                ? "border-2 border-blue-600 bg-blue-50/70 shadow-sm"
                                : "border border-zinc-200 hover:border-blue-400 hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className={`text-sm font-bold ${isSelected ? "text-blue-900" : "text-slate-900"}`}>
                                {srv.name}
                              </span>
                              {isSelected && (
                                <span className="px-2 py-0.5 bg-blue-600 text-white rounded-lg text-[10px] font-bold flex-shrink-0">
                                  {selectedQty}x
                                </span>
                              )}
                            </div>
                            <div className={`mt-3 flex items-center justify-between pt-2 border-t ${isSelected ? "border-blue-200/70" : "border-neutral-100"}`}>
                              <span className={`text-xs font-bold ${isSelected ? "text-blue-800" : "text-neutral-900"}`}>
                                Rp {srv.price.toLocaleString("id-ID")}
                              </span>
                              <span className={`text-[11px] font-bold uppercase tracking-wider ${isSelected ? "text-blue-600" : "text-slate-600 underline"}`}>
                                {isSelected ? "+ Tambah Lagi" : "+ Tambah"}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Add-On Services Section (Khusus Layanan Starts From) */}
                {(posCatalogTab === "all" || posCatalogTab === "addon") && packageList.some((srv) => String(srv.id || "").startsWith("ADD-") || String(srv.duration || "").toLowerCase() === "add-on") && (
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="font-serif text-base font-bold text-neutral-900">
                          Add-On Layanan (Khusus Starts From)
                        </h3>
                        <p className="text-[11px] text-neutral-500">
                          Tambahan biaya untuk layanan Hair Coloring, Highlights, Bleaching, Cornrow, &amp; Braid Box.
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 bg-zinc-100 text-zinc-800 border border-zinc-200 rounded-xl text-[10px] font-bold uppercase tracking-wider">
                        Add-On
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                      {packageList
                        .filter(
                          (srv) =>
                            (String(srv.id || "").startsWith("ADD-") || String(srv.duration || "").toLowerCase() === "add-on") &&
                            ((srv.branchId || "all") === "all" || srv.branchId === activePosBranch)
                        )
                        .map((addon) => (
                          <button
                            key={addon.id}
                            type="button"
                            onClick={() =>
                              addToCart({
                                id: addon.id,
                                name: addon.name,
                                price: addon.price,
                                type: "service",
                              })
                            }
                            className="p-3.5 border border-amber-200 bg-zinc-50/60 rounded-xl text-left hover:border-neutral-900 hover:bg-amber-50 transition-all cursor-pointer flex flex-col justify-between group"
                          >
                            <span className="text-xs font-semibold text-neutral-900 group-hover:text-black">
                              {addon.name}
                            </span>
                            <div className="mt-3 flex items-center justify-between pt-2 border-t border-amber-100">
                              <span className="text-xs font-bold text-neutral-900">
                                +Rp {addon.price.toLocaleString("id-ID")}
                              </span>
                              <span className="text-[11px] text-amber-800 font-bold">+ Tambah</span>
                            </div>
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {/* Products Section */}
                {(posCatalogTab === "all" || posCatalogTab === "product") && (
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <h3 className="font-serif text-base font-bold text-neutral-900 mb-4">
                    Katalog Produk Styling &amp; Retail
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {stockList.filter((s) => s.branchId === activePosBranch && s.stock > 0).length === 0 ? (
                      <div className="sm:col-span-3 p-6 text-center bg-neutral-50 border border-dashed border-neutral-200 rounded-xl text-xs text-neutral-500">
                        Belum ada produk dengan stok tersedia di {activePosBranch === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe"}. Tambahkan barang di menu Stok Barang.
                      </div>
                    ) : (
                      stockList
                        .filter((s) => s.branchId === activePosBranch && s.stock > 0)
                        .map((prod) => (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() =>
                              addToCart({
                                id: prod.id,
                                name: prod.name,
                                price: prod.price,
                                type: "product",
                              })
                            }
                            className="p-3.5 border border-zinc-200 rounded-xl text-left hover:border-neutral-900 hover:bg-neutral-50 transition-all cursor-pointer flex flex-col justify-between group"
                          >
                            <div>
                              <span className="text-xs font-semibold text-neutral-900 group-hover:text-black block">
                                {prod.name}
                              </span>
                              <span className="text-[10px] text-neutral-400 block mt-0.5">
                                Stok: {prod.stock} {prod.unit}
                              </span>
                            </div>
                            <div className="mt-3 flex items-center justify-between pt-2 border-t border-neutral-100">
                              <span className="text-xs font-bold text-neutral-900">
                                Rp {prod.price.toLocaleString("id-ID")}
                              </span>
                              <span className="text-[11px] text-neutral-950 font-extrabold uppercase tracking-wider underline">+ Tambah</span>
                            </div>
                          </button>
                        ))
                    )}
                  </div>
                </div>
                )}
              </div>

              {/* Right Order Bill / Cart (5 Cols — spacious for tablet/desktop typing) */}
              <div className="lg:col-span-5 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-6.5rem)] lg:overflow-y-auto">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <h3 className="text-base font-bold text-slate-900">Nota Transaksi</h3>
                  <span className="text-xs bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-xl font-semibold">
                    {cart.length} Item
                  </span>
                </div>

                {/* Form Inputs Customer & Capster */}
                <div className="space-y-3.5 mt-4 text-xs">
                  {user.role === "super_admin" && (
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Cabang Studio POS:
                      </label>
                      <select
                        value={activePosBranch}
                        onChange={(e) => {
                          const nextBranch = e.target.value === "cabang2" ? "cabang2" : "cabang1";
                          setPosBranch(nextBranch);
                          if (selectedBranch !== "all") {
                            setSelectedBranch(nextBranch);
                          }
                          setSelectedCapsterPos("");
                          setCart((prev) => prev.filter((item) => item.type !== "product"));
                        }}
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-bold focus:outline-none focus:border-neutral-900 bg-neutral-50"
                      >
                        <option value="cabang1">Studio 1 — Syeh Quro</option>
                        <option value="cabang2">Studio 2 — Telukjambe</option>
                      </select>
                    </div>
                  )}
                  {activeBookingIdPos && (
                    <div className="flex items-center justify-between px-3 py-1.5 bg-amber-50 border border-amber-300 rounded-xl text-[11px]">
                      <span className="font-bold text-amber-900">
                        Terhubung Booking: <span className="font-mono">{activeBookingIdPos}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveBookingIdPos(null)}
                        title="Lepas keterkaitan booking"
                        className="text-amber-700 hover:text-amber-950 font-bold cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] uppercase font-semibold text-slate-600 mb-1.5">
                      Nama Pelanggan:
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Mas Krisna"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase font-semibold text-slate-600 mb-1.5">
                      No. Telepon / WhatsApp (Loyalty):
                    </label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerPhone(val);
                        setRedeemLoyaltyFree(false);
                        const clean = val.replace(/\D/g, "");
                        if (clean.length >= 8) {
                          const found = customerList.find((c) => (c.phone || "").replace(/\D/g, "") === clean);
                          if (found && !customerName.trim()) {
                            setCustomerName(found.name);
                          }
                        }
                      }}
                      placeholder="Contoh: 081234567890"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm font-mono text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                    />
                    {cleanPosPhone.length >= 6 && (
                      matchedLoyaltyCustomer ? (
                        matchedLoyaltyCustomer.stampsCount >= loyaltyTarget ? (
                          <div className="mt-2 p-3 bg-amber-50 border border-zinc-200 rounded-xl space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold text-neutral-950">
                              <span>Member: {matchedLoyaltyCustomer.name}</span>
                              <span className="px-2 py-0.5 bg-neutral-950 text-white rounded-xl">
                                {matchedLoyaltyCustomer.stampsCount} / {loyaltyTarget} Cap
                              </span>
                            </div>
                            <p className="text-[11px] font-bold text-amber-900">
                              Customer bisa mendapatkan GRATIS CUKUR di checkout ini! Pilih opsi:
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setRedeemLoyaltyFree(true)}
                                className={`py-1.5 px-2 rounded-xl border border-zinc-200 text-[10px] font-bold cursor-pointer transition-all ${
                                  redeemLoyaltyFree
                                    ? "bg-blue-600 text-white"
                                    : "bg-white text-neutral-900 hover:bg-neutral-100"
                                }`}
                              >
                                Ambil Gratis Cukur
                              </button>
                              <button
                                type="button"
                                onClick={() => setRedeemLoyaltyFree(false)}
                                className={`py-1.5 px-2 rounded-xl border border-zinc-200 text-[10px] font-bold cursor-pointer transition-all ${
                                  !redeemLoyaltyFree
                                    ? "bg-blue-600 text-white"
                                    : "bg-white text-neutral-900 hover:bg-neutral-100"
                                }`}
                              >
                                Keep (Next Treatment)
                              </button>
                            </div>
                            {redeemLoyaltyFree && (
                              <p className="text-[10px] text-emerald-700 font-semibold">
                                Gratis cukur diterapkan. Setelah bayar, cap loyalty otomatis kembali ke 0.
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="mt-1.5 space-y-1">
                            <div className="px-2.5 py-1.5 bg-zinc-100 border border-zinc-200 rounded-xl text-[11px] font-bold text-emerald-800 flex items-center justify-between">
                              <span>Member: {matchedLoyaltyCustomer.name}</span>
                              <span>{matchedLoyaltyCustomer.stampsCount} / {loyaltyTarget} Cap (kurang {loyaltyTarget - matchedLoyaltyCustomer.stampsCount}x)</span>
                            </div>
                            {cart.length > 0 && !hasRegularHaircutInCart && (
                              <p className="text-[10px] text-neutral-500 px-1">
                                Cap loyalty hanya bertambah jika ada order paket Haircut biasa.
                              </p>
                            )}
                          </div>
                        )
                      ) : (
                        <div className="mt-1.5 px-2.5 py-1.5 bg-neutral-100 border border-neutral-300 rounded-xl text-[11px] text-neutral-600">
                          {hasRegularHaircutInCart
                            ? "Nomor baru — otomatis tercatat di Manajemen Customer & dapat +1 cap saat bayar."
                            : "Nomor baru — otomatis tercatat di Manajemen Customer (cap hanya untuk paket Haircut biasa)."}
                        </div>
                      )
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                      Capster Bertugas:
                    </label>
                    <select
                      value={selectedCapsterPos}
                      onChange={(e) => setSelectedCapsterPos(e.target.value)}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-white"
                    >
                      <option value="">-- Pilih Capster --</option>
                      {registeredCapsters
                        .filter((c) => c.branchId === activePosBranch)
                        .map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name} ({c.role})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Cart Items List (Grouped with Qty Stepper & Remove) */}
                <div className="mt-4 pt-3 border-t border-neutral-100 max-h-64 overflow-y-auto space-y-2.5">
                  {cart.length === 0 ? (
                    <p className="text-xs text-neutral-400 text-center py-6">
                      Belum ada layanan/produk yang dipilih.
                    </p>
                  ) : (
                    Object.values(
                      cart.reduce((acc, item, idx) => {
                        if (!acc[item.id]) {
                          acc[item.id] = { item, qty: 0, firstIdx: idx };
                        }
                        acc[item.id].qty += 1;
                        return acc;
                      }, {} as Record<string, { item: PosCartItem; qty: number; firstIdx: number }>)
                    ).map(({ item, qty, firstIdx }) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2.5 text-xs py-3 px-3.5 bg-blue-50/70 border border-blue-200 rounded-xl shadow-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 truncate">{item.name}</span>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase flex-shrink-0 ${
                                item.type === "service"
                                  ? "bg-blue-600 text-white"
                                  : "bg-emerald-600 text-white"
                              }`}
                            >
                              {item.type === "service" ? "Jasa" : "Produk"}
                            </span>
                          </div>
                          <span className="text-xs text-slate-600 block mt-1">
                            Rp {item.price.toLocaleString("id-ID")} × {qty} ={" "}
                            <strong className="text-blue-700 font-bold">
                              Rp {(item.price * qty).toLocaleString("id-ID")}
                            </strong>
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            type="button"
                            disabled={isCheckingOut}
                            onClick={() => removeFromCart(firstIdx)}
                            className="w-7 h-7 rounded-xl bg-white border border-blue-200 text-slate-700 hover:bg-blue-100 font-bold flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Kurangi 1"
                          >
                            -
                          </button>
                          <span className="w-6 text-center font-mono text-sm font-bold text-slate-900">
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={isCheckingOut}
                            onClick={() => addToCart(item)}
                            className="w-7 h-7 rounded-xl bg-white border border-blue-200 text-slate-700 hover:bg-blue-100 font-bold flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Tambah 1"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            disabled={isCheckingOut}
                            onClick={() => {
                              if (checkoutLockRef.current || isCheckingOut) return;
                              setCart((prev) => prev.filter((c) => c.id !== item.id));
                            }}
                            className="w-7 h-7 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 font-bold flex items-center justify-center ml-0.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Hapus item"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Promo Code Voucher Input */}
                <div className="mt-4 pt-3 border-t border-neutral-100">
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    KODE PROMO / VOUCHER DISKON:
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={promoCodeInput}
                      onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                      placeholder="Contoh: MONOHEMAT / PROMO35K"
                      className="flex-1 px-2.5 py-1.5 border border-zinc-200 rounded-xl text-xs font-mono font-bold uppercase focus:outline-none focus:border-neutral-900"
                    />
                    {appliedPromo ? (
                      <button
                        type="button"
                        onClick={handleRemovePromo}
                        className="px-2.5 py-1.5 bg-zinc-100 text-zinc-700 hover:bg-zinc-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                      >
                        Batal
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="px-3 py-1.5 bg-blue-600 text-white hover:bg-blue-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                      >
                        Terapkan
                      </button>
                    )}
                  </div>

                  {/* Voucher Aktif Siap Klik */}
                  {(() => {
                    const availablePosPromos = promoList.filter(
                      (p) => p.isActive && (p.branchId === "all" || p.branchId === activePosBranch)
                    );
                    if (availablePosPromos.length === 0) return null;
                    return (
                      <div className="mt-2.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                          Voucher Tersedia (Klik untuk pakai):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {availablePosPromos.map((p) => {
                            const isSelected = appliedPromo?.id === p.id;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() =>
                                  isSelected ? handleRemovePromo() : applyPromoByCode(p.code)
                                }
                                title={`${p.title} (Min. Rp ${p.minOrder.toLocaleString("id-ID")})`}
                                className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                                  isSelected
                                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                    : "bg-blue-50/70 text-blue-700 border-blue-200 hover:bg-blue-100"
                                }`}
                              >
                                <span className="font-mono font-bold">{p.code}</span>
                                <span className={isSelected ? "text-blue-100" : "text-blue-500"}>•</span>
                                <span>
                                  {p.type === "percentage"
                                    ? `${p.discountValue}%`
                                    : `Rp ${p.discountValue.toLocaleString("id-ID")}`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {promoFeedback.text && (
                    <p
                      className={`text-[11px] mt-1.5 font-medium ${
                        promoFeedback.type === "success"
                          ? "text-emerald-700"
                          : "text-rose-600"
                      }`}
                    >
                      {promoFeedback.text}
                    </p>
                  )}

                  {appliedPromo && (
                    <div className="mt-2 p-2 bg-zinc-100 border border-zinc-200 rounded-xl text-[11px] text-emerald-900 flex items-center justify-between">
                      <div>
                        <strong className="block font-mono">{appliedPromo.code}</strong>
                        <span className="text-[10px] text-emerald-700">{appliedPromo.title}</span>
                      </div>
                      <span className="font-bold text-emerald-800">
                        -Rp {promoDiscountAmount.toLocaleString("id-ID")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Total & Payment Method */}
                <div className="mt-4 pt-3 border-t border-neutral-200">
                  <div className="space-y-1 mb-3 text-xs">
                    <div className="flex items-center justify-between text-neutral-500">
                      <span>Subtotal:</span>
                      <span>Rp {totalCart.toLocaleString("id-ID")}</span>
                    </div>
                    {promoDiscountAmount > 0 && (
                      <div className="flex items-center justify-between text-emerald-600 font-medium">
                        <span>Diskon Promo ({appliedPromo?.code}):</span>
                        <span>-Rp {promoDiscountAmount.toLocaleString("id-ID")}</span>
                      </div>
                    )}
                    {loyaltyDiscountAmount > 0 && (
                      <div className="flex items-center justify-between text-amber-700 font-bold">
                        <span>Gratis Cukur Loyalty (6x Cap):</span>
                        <span>-Rp {loyaltyDiscountAmount.toLocaleString("id-ID")}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-sm font-bold text-neutral-900 pt-1.5 border-t border-neutral-100">
                      <span>Total Pembayaran:</span>
                      <span className="text-base font-serif">Rp {finalTotalCart.toLocaleString("id-ID")}</span>
                    </div>
                  </div>

                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1.5">
                    Metode Pembayaran:
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                    {(["QRIS", "Tunai", "Transfer", "Split"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(m);
                          if (m === "Split" && splitAmount1 <= 0 && finalTotalCart > 0) {
                            setSplitAmount1(Math.floor(finalTotalCart / 2));
                          }
                        }}
                        className={`py-2.5 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                          paymentMethod === m
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  {paymentMethod === "Split" && finalTotalCart > 0 && (() => {
                    const effectiveSplit1 = Math.max(0, Math.min(finalTotalCart, splitAmount1));
                    const effectiveSplit2 = Math.max(0, finalTotalCart - effectiveSplit1);
                    const isSplitValid = effectiveSplit1 > 0 && effectiveSplit2 > 0 && splitMethod1 !== splitMethod2;
                    return (
                    <div className="mb-4 p-3.5 bg-blue-50/50 border border-blue-200 rounded-xl space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                          Rincian Split Payment
                        </span>
                        <span className="text-[11px] font-mono font-bold text-blue-700">
                          Tagihan: Rp {finalTotalCart.toLocaleString("id-ID")}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Metode 1</label>
                          <select
                            value={splitMethod1}
                            onChange={(e) => {
                              const nextM = e.target.value as "QRIS" | "Tunai" | "Transfer";
                              setSplitMethod1(nextM);
                              if (nextM === splitMethod2) {
                                const fallback = (["QRIS", "Tunai", "Transfer"] as const).find((x) => x !== nextM) || "Tunai";
                                setSplitMethod2(fallback);
                              }
                            }}
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                          >
                            <option value="QRIS">QRIS</option>
                            <option value="Tunai">Tunai</option>
                            <option value="Transfer">Transfer</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nominal 1 (Rp)</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={formatRibuan(effectiveSplit1)}
                            onChange={(e) => {
                              const val = Math.min(finalTotalCart, parseRibuan(e.target.value));
                              setSplitAmount1(val);
                            }}
                            placeholder="30.000"
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono font-bold text-sm text-right text-slate-900 focus:outline-none focus:border-blue-600"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Metode 2 (Sisa Otomatis)</label>
                          <select
                            value={splitMethod2}
                            onChange={(e) => {
                              const nextM = e.target.value as "QRIS" | "Tunai" | "Transfer";
                              setSplitMethod2(nextM);
                              if (nextM === splitMethod1) {
                                const fallback = (["QRIS", "Tunai", "Transfer"] as const).find((x) => x !== nextM) || "QRIS";
                                setSplitMethod1(fallback);
                              }
                            }}
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                          >
                            <option value="QRIS">QRIS</option>
                            <option value="Tunai">Tunai</option>
                            <option value="Transfer">Transfer</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nominal 2 (Rp)</label>
                          <div className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 font-mono font-bold text-sm text-right text-slate-900">
                            Rp {effectiveSplit2.toLocaleString("id-ID")}
                          </div>
                        </div>
                      </div>

                      <div className={`p-2.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-1 ${
                        isSplitValid
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-rose-50 border-rose-200 text-rose-700"
                      }`}>
                        {isSplitValid ? (
                          <>
                            <span className="font-medium">
                              {splitMethod1} <strong>Rp {effectiveSplit1.toLocaleString("id-ID")}</strong> + {splitMethod2} <strong>Rp {effectiveSplit2.toLocaleString("id-ID")}</strong>
                            </span>
                            <span className="font-bold">Total Pas ✓</span>
                          </>
                        ) : (
                          <span className="font-semibold">
                            Isi Nominal 1 antara Rp 1 s/d Rp {Math.max(0, finalTotalCart - 1).toLocaleString("id-ID")} agar kedua metode terisi.
                          </span>
                        )}
                      </div>
                    </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={processTransaction}
                    disabled={cart.length === 0 || isCheckingOut}
                    className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isCheckingOut ? "Memproses..." : "Selesaikan Transaksi & Cetak"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB: RIWAYAT TRANSAKSI (MULTI-CABANG & SUPER ADMIN)
          ========================================================================= */}
          {activeTab === "transactions" && (
            <div className="space-y-6">
              {/* Branch & Mode Header Notice */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    
                    <h3 className="font-serif text-lg font-bold text-neutral-900">
                      Riwayat Transaksi &amp; Kasir
                    </h3>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider ${
                        user.role === "super_admin"
                          ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                          : "bg-zinc-100 text-zinc-700 border border-zinc-200"
                      }`}
                    >
                      {user.role === "super_admin" ? "Super Admin (Semua Cabang)" : user.branchName}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    {user.role === "super_admin"
                      ? "Memantau seluruh transaksi masuk dari Studio 1 Syeh Quro dan Studio 2 Telukjambe secara terpusat."
                      : `Log seluruh transaksi pembayaran layanan & produk khusus ${user.branchName}.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("pos")}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] transition-all flex items-center gap-2 shadow-xs cursor-pointer"
                  >
                    <span>+ Transaksi Baru (POS)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddExpenseModalOpen(true)}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] transition-all flex items-center gap-2 cursor-pointer"
                  >
                    <span>+ Catatan Pengeluaran</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const safeCsvCell = (val: string | number) => {
                        const s = String(val ?? "").replace(/"/g, '""');
                        return /^[=+\-@]/.test(s) ? `"'${s}"` : `"${s}"`;
                      };
                      const csvContent =
                        "data:text/csv;charset=utf-8," +
                        ["No Invoice,Cabang,Pelanggan,Capster,Item,Metode,Total,Status,Waktu"]
                          .concat(
                            filteredTransactions.map(
                              (t) =>
                                `${safeCsvCell(t.invoiceNo)},${safeCsvCell(t.branchName)},${safeCsvCell(t.customerName)},${safeCsvCell(t.capsterName)},${safeCsvCell(t.items.map((i) => i.name).join("; "))},${safeCsvCell(t.paymentMethod)},${t.totalAmount},${safeCsvCell(t.status)},${safeCsvCell(t.timestamp)}`
                            )
                          )
                          .join("\n");
                      const encodedUri = encodeURI(csvContent);
                      const link = document.createElement("a");
                      link.setAttribute("href", encodedUri);
                      link.setAttribute("download", `monokrom_transaksi_${effectiveBranch}.csv`);
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                    }}
                    className="px-3 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] border border-zinc-200 transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Ekspor CSV</span>
                  </button>
                </div>
              </div>

              {/* KPI Cards for Transactions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL TRANSAKSI
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-2 font-serif">
                    {filteredTransactions.length} Transaksi
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    {effectiveBranch === "all" ? "Akumulasi kedua cabang" : user.branchName}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL OMSET TRANSAKSI
                  </span>
                  <div className="text-2xl font-bold text-emerald-600 mt-2 font-serif">
                    Rp {filteredTransactions.reduce((acc, t) => acc + t.totalAmount, 0).toLocaleString("id-ID")}
                  </div>
                  <span className="text-xs text-emerald-700 font-medium mt-1 block">
                    100% Pembayaran Lunas
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TRANSAKSI NON-TUNAI (QRIS &amp; TF)
                  </span>
                  <div className="text-2xl font-bold text-blue-600 mt-2 font-serif">
                    {filteredTransactions.filter((t) => getPaymentSplitSummary(t.paymentMethod, t.totalAmount).hasNonTunai).length} TRX
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    Rp {filteredTransactions
                      .reduce((s, t) => s + getPaymentSplitSummary(t.paymentMethod, t.totalAmount).nonTunai, 0)
                      .toLocaleString("id-ID")}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TRANSAKSI TUNAI (CASH)
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-2 font-serif">
                    {filteredTransactions.filter((t) => getPaymentSplitSummary(t.paymentMethod, t.totalAmount).hasTunai).length} TRX
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    Rp {filteredTransactions
                      .reduce((s, t) => s + getPaymentSplitSummary(t.paymentMethod, t.totalAmount).tunai, 0)
                      .toLocaleString("id-ID")}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL PENGELUARAN
                  </span>
                  <div className="text-2xl font-bold text-rose-600 mt-2 font-serif">
                    {filteredExpenses.length} Catatan
                  </div>
                  <span className="text-xs text-rose-700 font-semibold mt-1 block">
                    Rp {filteredExpenses.reduce((s, e) => s + e.amount, 0).toLocaleString("id-ID")}
                  </span>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  {/* Search Input */}
                  <div className="relative flex-1">
                    <span className="absolute inset-y-0 left-3 flex items-center text-neutral-400 text-sm">
                      <svg className="w-4 h-4 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                    </span>
                    <input
                      type="text"
                      value={trxSearchQuery}
                      onChange={(e) => setTrxSearchQuery(e.target.value)}
                      placeholder="Cari nomor invoice, nama pelanggan, capster, atau layanan..."
                      className="w-full pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 transition-all bg-neutral-50/50"
                    />
                    {trxSearchQuery && (
                      <button
                        onClick={() => setTrxSearchQuery("")}
                        className="absolute inset-y-0 right-3 flex items-center text-neutral-400 hover:text-neutral-700 text-xs cursor-pointer"
                      >
                        
                      </button>
                    )}
                  </div>

                  {/* Payment Filter Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                    <span className="text-[10px] uppercase font-bold text-neutral-400 mr-1 flex-shrink-0">
                      Metode:
                    </span>
                    {(["all", "QRIS", "Tunai", "Transfer", "Split", "Pengeluaran"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTrxPaymentFilter(m)}
                        className={`px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] transition-all cursor-pointer flex-shrink-0 ${
                          trxPaymentFilter === m
                            ? m === "Pengeluaran"
                              ? "bg-blue-600 text-white shadow-xs"
                              : "bg-blue-600 text-white shadow-xs"
                            : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                        }`}
                      >
                        {m === "all" ? "Semua Metode" : m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date Filter Pills + Custom Date Picker */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-100 text-xs">
                  <span className="text-[10px] uppercase font-bold text-neutral-400 mr-1">
                    Tanggal:
                  </span>
                  {(
                    [
                      { id: "today", label: "Hari Ini" },
                      { id: "yesterday", label: "Kemarin" },
                      { id: "7days", label: "7 Hari" },
                      { id: "all", label: "Semua" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTrxDateFilterMode(opt.id)}
                      className={`px-2.5 py-1 rounded-xl border border-zinc-200 text-[11px] font-bold transition-all cursor-pointer ${
                        trxDateFilterMode === opt.id
                          ? "bg-blue-600 text-white"
                          : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <input
                    type="date"
                    value={trxSelectedDate}
                    onChange={(e) => {
                      if (e.target.value) {
                        setTrxSelectedDate(e.target.value);
                        setTrxDateFilterMode("custom");
                      }
                    }}
                    className={`px-2.5 py-1 rounded-xl border-2 text-[11px] font-bold cursor-pointer ${
                      trxDateFilterMode === "custom"
                        ? "border-neutral-950 bg-amber-100 text-neutral-950"
                        : "border-neutral-300 bg-white text-neutral-700"
                    }`}
                  />
                </div>

                {/* Super Admin Quick Branch Filter Pills in Table */}
                {user.role === "super_admin" && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100 text-xs">
                    <span className="text-[10px] uppercase font-bold text-neutral-400">
                      Filter Cabang:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedBranch("all")}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedBranch === "all"
                          ? "bg-blue-600 text-white font-semibold shadow-xs"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                      }`}
                    >
                      Semua Cabang ({transactions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBranch("cabang1")}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedBranch === "cabang1"
                          ? "bg-blue-600 text-white font-semibold shadow-xs"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                      }`}
                    >
                      Studio 1 — Syeh Quro ({transactions.filter((t) => t.branchId === "cabang1").length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBranch("cabang2")}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedBranch === "cabang2"
                          ? "bg-blue-600 text-white font-semibold shadow-xs"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                      }`}
                    >
                      Studio 2 — Telukjambe ({transactions.filter((t) => t.branchId === "cabang2").length})
                    </button>
                  </div>
                )}
              </div>

              {/* Transactions Data Table */}
              {trxPaymentFilter !== "Pengeluaran" && (
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-neutral-900">
                      Daftar Entri Transaksi
                    </h4>
                    <span className="text-[11px] text-neutral-500">
                      Menampilkan {filteredTransactions.length} dari total {transactions.length} transaksi
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">No. Invoice</th>
                        <th className="p-3.5">Waktu</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5">Pelanggan</th>
                        <th className="p-3.5">Capster</th>
                        <th className="p-3.5">Item / Layanan</th>
                        <th className="p-3.5">Metode</th>
                        <th className="p-3.5">Total Bayar</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {filteredTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-8 text-center text-neutral-400 text-xs">
                            Tidak ada transaksi yang cocok dengan pencarian / filter Anda.
                          </td>
                        </tr>
                      ) : (
                        filteredTransactions.map((trx) => (
                          <tr key={trx.id} className="hover:bg-neutral-50/70 transition-colors">
                            <td className="p-3.5 font-mono font-bold text-neutral-900 whitespace-nowrap">
                              {trx.invoiceNo}
                            </td>
                            <td className="p-3.5 text-neutral-500 text-[11px] whitespace-nowrap">
                              {trx.timestamp}
                            </td>
                            <td className="p-3.5 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                  trx.branchId === "cabang1"
                                    ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                    : "bg-indigo-100 text-indigo-900 border border-indigo-200"
                                }`}
                              >
                                {trx.branchId === "cabang1" ? "Studio 1 (Syeh Quro)" : "Studio 2 (Telukjambe)"}
                              </span>
                            </td>
                            <td className="p-3.5 font-semibold text-neutral-900 whitespace-nowrap">
                              {trx.customerName}
                            </td>
                            <td className="p-3.5 text-neutral-700 whitespace-nowrap">
                              {trx.capsterName}
                            </td>
                            <td className="p-3.5">
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {trx.items.map((item, idx) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 bg-neutral-100 text-neutral-800 rounded-xl text-[10px] font-medium"
                                  >
                                    {item.name}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="p-3.5 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                  trx.paymentMethod === "QRIS"
                                    ? "bg-blue-50 text-blue-700 border border-blue-200"
                                    : trx.paymentMethod === "Tunai"
                                    ? "bg-zinc-100 text-emerald-700 border border-zinc-200"
                                    : trx.paymentMethod.startsWith("Split")
                                    ? "bg-amber-50 text-amber-800 border border-amber-200"
                                    : "bg-purple-50 text-purple-700 border border-purple-200"
                                }`}
                              >
                                {trx.paymentMethod}
                              </span>
                            </td>
                            <td className="p-3.5 font-bold text-neutral-900 font-serif whitespace-nowrap">
                              Rp {trx.totalAmount.toLocaleString("id-ID")}
                            </td>
                            <td className="p-3.5 whitespace-nowrap">
                              <span className="text-emerald-600 font-bold flex items-center gap-1">
                                
                                <span>{trx.status}</span>
                              </span>
                            </td>
                            <td className="p-3.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedReceipt(trx)}
                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-bold transition-all cursor-pointer shadow-xs"
                              >
                                Struk
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                {hasMoreTransactions && (
                  <div className="p-4 border-t border-neutral-200 bg-neutral-50 flex items-center justify-between">
                    <span className="text-xs text-neutral-500">
                      Menampilkan {transactions.length} transaksi terbaru. Masih ada riwayat lebih lama di database.
                    </span>
                    <button
                      type="button"
                      disabled={isLoadingMoreTrx}
                      onClick={loadMoreTransactions}
                      className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isLoadingMoreTrx ? "Memuat..." : "Muat Transaksi Lebih Lama"}
                    </button>
                  </div>
                )}
              </div>
              )}

              {/* Expenses Table inside Riwayat Transaksi */}
              {(trxPaymentFilter === "all" || trxPaymentFilter === "Pengeluaran") && (
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-neutral-900">
                      Catatan Pengeluaran Operasional
                    </h4>
                    <span className="text-[11px] text-neutral-500">
                      Menampilkan {filteredExpenses.length} catatan pengeluaran (otomatis mengurangi Laba Bersih di Laporan Keuangan)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddExpenseModalOpen(true)}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-zinc-200 text-xs font-bold shadow-xs cursor-pointer"
                  >
                    + Catatan Pengeluaran
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px] uppercase font-semibold">
                      <tr>
                        <th className="p-3.5">Tanggal</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5">Kategori</th>
                        <th className="p-3.5">Keterangan</th>
                        <th className="p-3.5 text-right">Nominal</th>
                        <th className="p-3.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {filteredExpenses.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-neutral-400">
                            Belum ada catatan pengeluaran. Klik tombol &ldquo;+ Catatan Pengeluaran&rdquo; untuk menambah.
                          </td>
                        </tr>
                      ) : (
                        filteredExpenses.map((exp) => (
                          <tr key={exp.id}>
                            <td className="p-3.5 font-mono whitespace-nowrap">{exp.expenseDate}</td>
                            <td className="p-3.5 whitespace-nowrap">{exp.branchId === "cabang1" ? "Syeh Quro" : "Telukjambe"}</td>
                            <td className="p-3.5">
                              <span className="px-2 py-0.5 bg-neutral-100 border border-neutral-300 rounded-xl text-[10px] font-bold">
                                {exp.category}
                              </span>
                            </td>
                            <td className="p-3.5 font-medium text-neutral-900">{exp.description}</td>
                            <td className="p-3.5 text-right font-bold text-rose-600 whitespace-nowrap">
                              -Rp {exp.amount.toLocaleString("id-ID")}
                            </td>
                            <td className="p-3.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(exp)}
                                className="px-3 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-zinc-200 rounded-xl text-[11px] font-bold shadow-xs active:scale-[0.99] transition-all cursor-pointer"
                              >
                                Hapus
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB 3: LAPORAN KEUANGAN
          ========================================================================= */}
          {activeTab === "finance" && (
            <div className="space-y-6">
              {/* Period Filter Bar (Harian / Mingguan / Bulanan) */}
              <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 mr-1">
                    PERIODE LAPORAN:
                  </span>
                  {(
                    [
                      { id: "daily", label: "Harian" },
                      { id: "weekly", label: "Mingguan" },
                      { id: "monthly", label: "Bulanan" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setFinancePeriodMode(mode.id)}
                      className={`px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-xl border border-zinc-200 transition-all cursor-pointer ${
                        financePeriodMode === mode.id
                          ? "bg-neutral-950 text-white shadow-none translate-x-[1px] translate-y-[1px]"
                          : "bg-white text-neutral-950 hover:bg-neutral-100 shadow-xs"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {financePeriodMode === "daily" && (
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                        Tanggal:
                      </label>
                      <input
                        type="date"
                        value={financeSelectedDate}
                        onChange={(e) => e.target.value && setFinanceSelectedDate(e.target.value)}
                        className="px-3 py-1.5 bg-neutral-50 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-950 focus:outline-none"
                      />
                    </div>
                  )}

                  {financePeriodMode === "weekly" && (
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                        Minggu dari tanggal:
                      </label>
                      <input
                        type="date"
                        value={financeSelectedDate}
                        onChange={(e) => e.target.value && setFinanceSelectedDate(e.target.value)}
                        className="px-3 py-1.5 bg-neutral-50 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-950 focus:outline-none"
                      />
                    </div>
                  )}

                  {financePeriodMode === "monthly" && (
                    <div className="flex items-center gap-2">
                      <select
                        value={financeSelectedMonth}
                        onChange={(e) => setFinanceSelectedMonth(Number(e.target.value))}
                        className="px-3 py-1.5 bg-neutral-50 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-950 focus:outline-none cursor-pointer"
                      >
                        {MONTH_NAMES_ID.map((name, idx) => (
                          <option key={name} value={idx + 1}>
                            {name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={financeSelectedYear}
                        onChange={(e) => setFinanceSelectedYear(Number(e.target.value))}
                        className="px-3 py-1.5 bg-neutral-50 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-950 focus:outline-none cursor-pointer"
                      >
                        {financeAvailableYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <span className="px-2.5 py-1.5 bg-neutral-100 border border-zinc-200 rounded-xl text-[11px] font-mono font-bold text-neutral-900 inline-flex items-center gap-2">
                    {isFinanceLoading && (
                      <span className="w-3 h-3 border-2 border-blue-600 border-t-transparent rounded-full animate-spin inline-block" />
                    )}
                    <span>
                      {isFinanceLoading ? "Memuat laporan..." : `${financePeriodLabel} (${financeTrxCountDisplay} TRX)`}
                    </span>
                  </span>
                </div>
              </div>

              {/* Financial KPI Summary */}
              <div className={`grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 transition-opacity duration-200 ${isFinanceLoading ? "opacity-60 pointer-events-none" : ""}`}>
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL PENDAPATAN KOTOR ({financePeriodMode === "daily" ? "HARIAN" : financePeriodMode === "weekly" ? "MINGGUAN" : "BULANAN"})
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-2 font-serif">
                    Rp {financeIncome.toLocaleString("id-ID")}
                  </div>
                  <span className="text-xs text-emerald-600 mt-1 block">
                    Periode {financePeriodLabel}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    BAGI HASIL / KOMISI CAPSTER
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-2 font-serif">
                    Rp {financeCommission.toLocaleString("id-ID")}
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">Berdasarkan skema komisi masing-masing capster</span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    PENGELUARAN, HPP &amp; GAJI
                  </span>
                  <div className="text-2xl font-bold text-rose-600 mt-2 font-serif">
                    Rp {(financeExpense + financeCogs + financePayrollBasePaid).toLocaleString("id-ID")}
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    Ops Rp {financeExpense.toLocaleString("id-ID")} • HPP Rp {financeCogs.toLocaleString("id-ID")} • Gaji Rp {financePayrollBasePaid.toLocaleString("id-ID")}
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    ESTIMASI LABA BERSIH STUDIO
                  </span>
                  <div className={`text-2xl font-bold mt-2 font-serif ${financeNetProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {financeNetProfit < 0 ? "-" : ""}Rp {Math.abs(financeNetProfit).toLocaleString("id-ID")}
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">Pendapatan - komisi - HPP produk - gaji - ops</span>
                </div>
              </div>

              {/* Transactions Table in Finance */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-base font-bold text-neutral-900">
                      Rincian Transaksi ({financePeriodLabel})
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Daftar transaksi masuk dari sistem POS kasir {user.branchName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("transactions")}
                      className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                    >
                      Buka Riwayat Lengkap
                    </button>
                    <button
                      type="button"
                      onClick={handleExportFinanceCsv}
                      className="px-3.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-bold rounded-xl border border-zinc-200 transition-colors cursor-pointer"
                    >
                      Ekspor CSV
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">ID Transaksi</th>
                        <th className="p-3.5">Tanggal</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5">Pelanggan</th>
                        <th className="p-3.5">Capster</th>
                        <th className="p-3.5">Layanan/Produk</th>
                        <th className="p-3.5">Metode</th>
                        <th className="p-3.5 text-right">Nominal</th>
                        <th className="p-3.5 text-right">Komisi Capster</th>
                        <th className="p-3.5 text-right">Laba Bersih</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">Struk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {financeFilteredTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="p-8 text-center text-xs font-semibold text-neutral-500">
                            Belum ada transaksi pada periode {financePeriodLabel}.
                          </td>
                        </tr>
                      ) : (
                        financeFilteredTransactions.map((t) => {
                          const comm = getTransactionCommissionBreakdown(t);
                          const net = Math.max(0, t.totalAmount - comm.total);
                          const parts: string[] = [];
                          if (comm.treatment > 0) parts.push(`Treatment Rp ${comm.treatment.toLocaleString("id-ID")}`);
                          if (comm.product > 0) parts.push(`Produk Rp ${comm.product.toLocaleString("id-ID")}`);
                          if (comm.overtime > 0) parts.push(`Lembur Rp ${comm.overtime.toLocaleString("id-ID")}`);
                          return (
                            <tr key={t.id}>
                              <td className="p-3.5 font-mono font-bold text-neutral-900 whitespace-nowrap">{t.invoiceNo}</td>
                              <td className="p-3.5 text-[11px] text-neutral-600 whitespace-nowrap">{t.timestamp}</td>
                              <td className="p-3.5 font-medium whitespace-nowrap">{t.branchId === "cabang1" ? "Syeh Quro" : "Telukjambe"}</td>
                              <td className="p-3.5 font-medium text-neutral-900">{t.customerName}</td>
                              <td className="p-3.5 whitespace-nowrap">
                                <span className="font-semibold text-neutral-900 block">{t.capsterName}</span>
                                {t.isOvertime && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-800 text-[9px] font-bold">
                                    Luar Jam
                                  </span>
                                )}
                              </td>
                              <td className="p-3.5">{t.items.map((i) => `${i.name}${i.quantity > 1 ? ` (x${i.quantity})` : ""}`).join(", ")}</td>
                              <td className="p-3.5">
                                <span
                                  className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                    t.paymentMethod === "QRIS"
                                      ? "bg-blue-50 text-blue-700"
                                      : t.paymentMethod === "Tunai"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : t.paymentMethod.startsWith("Split")
                                      ? "bg-amber-50 text-amber-800"
                                      : "bg-purple-50 text-purple-700"
                                  }`}
                                >
                                  {t.paymentMethod}
                                </span>
                              </td>
                              <td className="p-3.5 text-right font-bold text-neutral-900 font-serif whitespace-nowrap">
                                Rp {t.totalAmount.toLocaleString("id-ID")}
                              </td>
                              <td className="p-3.5 text-right whitespace-nowrap">
                                <span className="font-bold text-amber-700 block">
                                  Rp {comm.total.toLocaleString("id-ID")}
                                </span>
                                {parts.length > 0 && (
                                  <span className="text-[10px] text-neutral-500 block">
                                    {parts.join(" • ")}
                                  </span>
                                )}
                              </td>
                              <td className="p-3.5 text-right font-bold text-emerald-700 font-serif whitespace-nowrap">
                                Rp {net.toLocaleString("id-ID")}
                              </td>
                              <td className="p-3.5">
                                <span className="text-emerald-600 font-bold">Lunas</span>
                              </td>
                              <td className="p-3.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedReceipt(t)}
                                  className="text-[11px] text-neutral-900 hover:underline font-bold cursor-pointer"
                                >
                                  Lihat
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {financeFilteredTransactions.length > 0 && (
                      <tfoot className="bg-neutral-100 border-t-2 border-neutral-950 font-bold text-xs">
                        <tr>
                          <td colSpan={7} className="p-3.5 text-right uppercase tracking-wider text-neutral-700">
                            Total Periode ({financeFilteredTransactions.length} Transaksi)
                          </td>
                          <td className="p-3.5 text-right text-neutral-950 font-serif whitespace-nowrap">
                            Rp {financeIncome.toLocaleString("id-ID")}
                          </td>
                          <td className="p-3.5 text-right text-amber-700 whitespace-nowrap">
                            Rp {financeCommission.toLocaleString("id-ID")}
                          </td>
                          <td className="p-3.5 text-right text-emerald-700 font-serif whitespace-nowrap">
                            Rp {financeNetProfit.toLocaleString("id-ID")}
                          </td>
                          <td colSpan={2}></td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 4: ABSENSI CAPSTER (DENGAN LIVE CAMERA & VALIDASI ID RESMI)
          ========================================================================= */}
          {activeTab === "attendance" && (
            <div className="space-y-6">
              {/* Rules & Policy Notice */}
              <div className="p-4 bg-neutral-900 text-white rounded-xl border border-neutral-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3">
                  
                  <div>
                    <h4 className="font-serif font-bold text-sm tracking-wide text-white">
                      ATURAN PRESENSI HARIAN MONOKROM HAIR STUDIO
                    </h4>
                    <p className="text-[11px] text-neutral-400 mt-0.5">
                      Jam masuk kerja pagi maksimal pukul <strong className="text-amber-400">{studioSettings.attendanceStartTime} WIB</strong>. Lewat dari pukul {studioSettings.attendanceStartTime} otomatis tercatat <strong className="text-rose-400">Terlambat</strong>. Jam akhir operasional: <strong className="text-amber-400">{studioSettings.attendanceEndTime} WIB</strong>.
                      Presensi wajib menggunakan <strong className="text-amber-400">ID Capster Resmi</strong> &amp; foto live selfie langsung dari kamera.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-neutral-800 rounded-xl text-neutral-300 font-mono font-bold text-xs">
                    Batas: {studioSettings.attendanceStartTime} WIB
                  </span>
                </div>
              </div>

              {/* Form Presensi Masuk Pagi (Card Interaktif) */}
              {user.role === "capster" ? (
                <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 bg-neutral-900 text-white rounded-xl text-[10px] font-mono font-bold">
                          STATUS AKSES PRESENSI: READ-ONLY
                        </span>
                        <span className="px-2 py-0.5 bg-amber-100 text-amber-900 rounded-xl text-[10px] font-bold border border-amber-200">
                          Device Pribadi Capster
                        </span>
                      </div>
                      <h3 className="font-serif text-base font-bold text-neutral-900">
                        Presensi Kehadiran Terpusat di Tablet / PC Kasir Studio
                      </h3>
                      <p className="text-xs text-neutral-500 max-w-2xl leading-relaxed">
                        Sesuai SOP Monokrom Hair Studio, presensi masuk pagi dengan foto kamera langsung (live camera) <strong>hanya dapat dilakukan melalui perangkat kasir resmi yang berada di studio cabang</strong>. Akun pribadi capster hanya diperuntukkan untuk memantau rekap riwayat kehadiran &amp; ketepatan waktu Anda.
                      </p>
                    </div>

                    <div className="bg-neutral-50 p-3.5 rounded-xl border border-zinc-200 text-xs w-full sm:w-auto text-left sm:text-right">
                      <span className="text-[10px] uppercase font-bold text-neutral-400 block">ID RESMI ANDA</span>
                      <span className="font-mono font-bold text-sm text-neutral-900 block">{user.capsterId || "MKS-01"}</span>
                      <span className="text-[11px] text-neutral-600 block">{user.name}</span>
                    </div>
                  </div>
                </div>
              ) : user.role === "branch_admin" ? (
                <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <div className="border-b border-neutral-200 pb-4 mb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-base font-bold text-neutral-900">
                        Terminal Presensi Masuk Pagi (Device Studio Kasir)
                      </h3>
                      <p className="text-xs text-neutral-500">
                        Pindai wajah / live selfie capster menggunakan kamera langsung studio. Tidak dapat mengambil dari galeri.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 bg-neutral-100 text-neutral-700 font-mono text-[11px] font-bold rounded-xl">
                      Terminal Resmi: {user.branchName}
                    </span>
                  </div>

                  {clockInSuccess && (
                    <div className="mb-4 p-3 bg-zinc-100 border border-zinc-200 text-emerald-900 rounded-xl text-xs font-bold">
                      {clockInSuccess}
                    </div>
                  )}

                  {clockInError && (
                    <div className="mb-4 p-3 bg-rose-50 border border-rose-300 text-rose-900 rounded-xl text-xs font-bold">
                      {clockInError}
                    </div>
                  )}

                  <form onSubmit={submitClockIn} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Left Column: ID Input & Verification */}
                    <div className="lg:col-span-6 space-y-4">
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                          Pilih Capster Terdaftar (Cabang Ini) *
                        </label>
                        <select
                          value={clockInForm.capsterId}
                          onChange={(e) =>
                            setClockInForm({ capsterId: e.target.value.toUpperCase() })
                          }
                          className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white font-semibold focus:outline-none focus:border-neutral-900 mb-3"
                        >
                          <option value="">-- Pilih Nama / ID Capster --</option>
                          {registeredCapsters
                            .filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch))
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.id} — {c.name} ({c.role})
                              </option>
                            ))}
                        </select>

                        <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                          Atau Ketik ID Capster Resmi *
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            required
                            value={clockInForm.capsterId}
                            onChange={(e) =>
                              setClockInForm({ capsterId: e.target.value.toUpperCase() })
                            }
                            placeholder="Contoh: MKS-01"
                            className="flex-1 px-3 py-2 border border-zinc-200 rounded-xl text-xs font-mono font-bold uppercase focus:outline-none focus:border-neutral-900"
                          />
                        </div>
                        <span className="text-[10px] text-neutral-400 mt-1 block">
                          *Otomatis terisi saat memilih capster dari daftar di atas.
                        </span>
                      </div>

                      {/* Detected Capster Card */}
                      {clockInForm.capsterId && (
                        <div className="p-3.5 bg-neutral-50 border border-zinc-200 rounded-xl text-xs">
                          <span className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">
                            DATA CAPSTER TERDETEKSI:
                          </span>
                          {(() => {
                            const cap = registeredCapsters.find(
                              (c) => c.id.toUpperCase() === clockInForm.capsterId.trim().toUpperCase()
                            );
                            if (!cap) {
                              return (
                                <span className="text-rose-600 font-semibold block text-[11px]">
                                  ID Capster tidak terdaftar di Super Admin.
                                </span>
                              );
                            }
                            return (
                              <div>
                                <strong className="text-sm text-neutral-900 block font-serif">{cap.name}</strong>
                                <span className="text-neutral-500 text-[11px] block">{cap.role} • {cap.branchName}</span>
                                <span className="mt-1 inline-block px-2 py-0.5 bg-zinc-100 text-zinc-800 border border-zinc-200 rounded-xl text-[9px] font-bold">
                                  Terverifikasi Resmi
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>

                    {/* Right Column: Live Camera Capture */}
                    <div className="lg:col-span-6 space-y-3">
                      <label className="block text-[10px] uppercase font-bold text-neutral-500">
                        Foto Kehadiran Live (Kamera Langsung — Bukan dari Galeri) *
                      </label>

                      {/* Camera Viewport Container */}
                      <div className="relative w-full aspect-video bg-neutral-900 rounded-xl overflow-hidden border-2 border-dashed border-neutral-300 flex items-center justify-center">
                        {/* State 1: Live Video Streaming */}
                        {isCameraActive && (
                          <div className="relative w-full h-full">
                            <video
                              ref={videoRef}
                              autoPlay
                              playsInline
                              muted
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-2 left-2 bg-zinc-900 text-white text-[9px] px-2 py-0.5 rounded-xl font-bold uppercase tracking-wider flex items-center gap-1 animate-pulse">
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                              <span>LIVE CAMERA</span>
                            </div>
                            <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-3">
                              <button
                                type="button"
                                onClick={takeLiveSnapshot}
                                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs rounded-xl shadow-lg cursor-pointer flex items-center gap-1.5"
                              >
                                <span>Jepret Foto Live</span>
                              </button>
                              <button
                                type="button"
                                onClick={stopLiveCamera}
                                className="px-3 py-2 bg-neutral-800/80 hover:bg-neutral-800 text-white text-xs rounded-xl cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        )}

                        {/* State 2: Photo Already Captured */}
                        {!isCameraActive && capturedPhoto && (
                          <div className="relative w-full h-full">
                            <img
                              src={capturedPhoto}
                              alt="Selfie Kehadiran"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-2 right-2 bg-emerald-600 text-white text-[9px] px-2 py-0.5 rounded-xl font-bold flex items-center gap-1">
                              <span>Foto Live Tersimpan</span>
                            </div>
                            <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={startLiveCamera}
                                className="px-3 py-1.5 bg-neutral-900/90 text-white text-xs font-bold rounded-xl hover:bg-neutral-900 cursor-pointer"
                              >
                                Foto Ulang
                              </button>
                            </div>
                          </div>
                        )}

                        {/* State 3: Standby - No Camera Active, No Photo Captured */}
                        {!isCameraActive && !capturedPhoto && (
                          <div className="text-center p-6 space-y-3">
                            <div className="w-12 h-12 rounded-full bg-neutral-800 text-neutral-400 mx-auto flex items-center justify-center">
                              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                              </svg>
                            </div>
                            <div>
                              <p className="text-xs font-bold text-white">Kamera Studio Siap Digunakan</p>
                              <p className="text-[10px] text-neutral-400 mt-0.5">
                                Hanya foto live langsung dari kamera. Unggah galeri dinonaktifkan.
                              </p>
                            </div>
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={startLiveCamera}
                                className="px-4 py-2 bg-white text-neutral-900 hover:bg-neutral-100 rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] cursor-pointer transition-all shadow-xs flex items-center gap-1.5"
                              >
                                <span>Buka Live Camera</span>
                              </button>
                              <label className="px-3 py-2 bg-neutral-800 text-neutral-200 hover:bg-neutral-700 rounded-xl text-xs font-bold cursor-pointer transition-all">
                                <span>Kamera Bawaan HP</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="user"
                                  onChange={handleNativeCameraInput}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Submit Button */}
                      <button
                        type="submit"
                        disabled={!capturedPhoto || !clockInForm.capsterId}
                        className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] uppercase tracking-wider transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm flex items-center justify-center gap-2 mt-4"
                      >
                        <span>Kirim Presensi Masuk Pagi</span>
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}

              {/* Master Data Capster Terdaftar di Super Admin */}
              {user.role === "super_admin" && (
                <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-sm font-bold text-neutral-900">
                        Master Data ID Capster Resmi (Didaftarkan di Super Admin)
                      </h3>
                      <p className="text-[11px] text-neutral-500">
                        Hanya ID yang tertera di bawah ini yang dapat melakukan presensi kehadiran harian.
                      </p>
                    </div>
                    <span className="text-[10px] bg-neutral-100 px-2 py-1 rounded-xl font-bold text-neutral-700">
                      Total: {registeredCapsters.length} Capster Terdaftar
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                        <tr>
                          <th className="p-3">ID Capster</th>
                          <th className="p-3">Nama Lengkap</th>
                          <th className="p-3">Cabang Bertugas</th>
                          <th className="p-3">Posisi</th>
                          <th className="p-3">Status Otorisasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-neutral-700">
                        {registeredCapsters
                          .filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch))
                          .map((c) => (
                            <tr key={c.id}>
                              <td className="p-3 font-mono font-bold text-neutral-900">{c.id}</td>
                              <td className="p-3 font-semibold text-neutral-900">{c.name}</td>
                              <td className="p-3">
                                <span
                                  className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                    c.branchId === "cabang1"
                                      ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                      : "bg-indigo-100 text-indigo-900 border border-indigo-200"
                                  }`}
                                >
                                  {c.branchName}
                                </span>
                              </td>
                              <td className="p-3 text-neutral-500">{c.role}</td>
                              <td className="p-3">
                                <span className="text-emerald-700 font-bold flex items-center gap-1 text-[11px]">
                                  <span>Aktif Resmi</span>
                                </span>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Attendance Table */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-base font-bold text-neutral-900">
                      {user.role === "capster"
                        ? `Riwayat Presensi Kehadiran Saya (${user.name})`
                        : `Log Presensi Masuk (${selectedBranch === "all" ? "Kedua Cabang Studio" : user.branchName})`}
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Data kehadiran real-time dilengkapi bukti foto live camera dan status ketepatan waktu.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {(
                      [
                        { id: "today", label: "Hari Ini" },
                        { id: "yesterday", label: "Kemarin" },
                        { id: "7days", label: "7 Hari" },
                        { id: "all", label: "Semua" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAttDateFilterMode(opt.id)}
                        className={`px-2.5 py-1 rounded-xl border border-zinc-200 text-[11px] font-bold transition-all cursor-pointer ${
                          attDateFilterMode === opt.id
                            ? "bg-blue-600 text-white"
                            : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <input
                      type="date"
                      value={attSelectedDate}
                      onChange={(e) => {
                        if (e.target.value) {
                          setAttSelectedDate(e.target.value);
                          setAttDateFilterMode("custom");
                        }
                      }}
                      className={`px-2.5 py-1 rounded-xl border-2 text-[11px] font-bold cursor-pointer ${
                        attDateFilterMode === "custom"
                          ? "border-neutral-950 bg-amber-100 text-neutral-950"
                          : "border-neutral-300 bg-white text-neutral-700"
                      }`}
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">Foto Live</th>
                        <th className="p-3.5">ID Capster</th>
                        <th className="p-3.5">Nama Capster</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5">Posisi</th>
                        <th className="p-3.5">Jam Masuk</th>
                        <th className="p-3.5">Jam Pulang</th>
                        <th className="p-3.5">Batas Pagi</th>
                        <th className="p-3.5">Status Kehadiran</th>
                        {user.role === "super_admin" && <th className="p-3.5 text-center">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {filteredAttendance.length === 0 ? (
                        <tr>
                          <td colSpan={user.role === "super_admin" ? 10 : 9} className="p-8 text-center text-xs text-neutral-400">
                            Belum ada data presensi pada tanggal yang dipilih.
                          </td>
                        </tr>
                      ) : (
                      filteredAttendance.map((att) => (
                        <tr key={att.id} className="hover:bg-neutral-50/70 transition-colors">
                          <td className="p-3.5">
                            {att.photoUrl ? (
                              <button
                                type="button"
                                onClick={() => setPreviewPhotoModal(att.photoUrl || null)}
                                className="w-10 h-10 rounded-xl overflow-hidden border border-zinc-200 relative shadow-xs hover:opacity-80 transition-opacity cursor-pointer block"
                              >
                                <img
                                  src={att.photoUrl}
                                  alt={att.capsterName}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ) : att.hasPhoto ? (
                              <button
                                type="button"
                                onClick={() => handlePreviewAttendancePhoto(att)}
                                disabled={loadingPhotoId === att.id}
                                className="px-2.5 py-1.5 rounded-xl border border-zinc-200 bg-neutral-100 hover:bg-neutral-200 text-[10px] font-bold text-neutral-900 shadow-xs cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                {loadingPhotoId === att.id ? "Memuat..." : "Lihat Foto"}
                              </button>
                            ) : (
                              <span className="text-neutral-400 text-[10px]">No Photo</span>
                            )}
                          </td>
                          <td className="p-3.5 font-mono font-bold text-neutral-900">{att.capsterId}</td>
                          <td className="p-3.5 font-bold text-neutral-900">{att.capsterName}</td>
                          <td className="p-3.5">
                            <span
                              className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                att.branchId === "cabang1"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-indigo-100 text-indigo-900"
                              }`}
                            >
                              {att.branchId === "cabang1" ? "Syeh Quro" : "Telukjambe"}
                            </span>
                          </td>
                          <td className="p-3.5 text-neutral-500">{att.role}</td>
                          <td className="p-3.5 font-mono font-bold text-neutral-900">{att.clockIn}</td>
                          <td className="p-3.5 font-mono">
                            {att.clockOut && att.clockOut !== "Belum" ? (
                              <span className="font-bold text-neutral-900">{att.clockOut}</span>
                            ) : user.role === "branch_admin" ? (
                              <button
                                type="button"
                                onClick={() => handleClockOut(att.id)}
                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold rounded-xl cursor-pointer transition-colors"
                              >
                                Absen Pulang
                              </button>
                            ) : (
                              <span className="text-neutral-400">Belum</span>
                            )}
                          </td>
                          <td className="p-3.5 font-mono text-neutral-400">{studioSettings.attendanceStartTime} WIB</td>
                          <td className="p-3.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-xl text-[10px] font-bold inline-flex items-center gap-1 ${
                                att.status === "Tepat Waktu"
                                  ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                  : att.status === "Terlambat"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-neutral-100 text-neutral-700"
                              }`}
                            >
                              
                              <span>
                                {att.status}
                                {att.lateMinutes ? ` (+${att.lateMinutes} mnt)` : ""}
                              </span>
                            </span>
                          </td>
                          {user.role === "super_admin" && (
                            <td className="p-3.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingAttendance({
                                    id: att.id,
                                    capsterName: att.capsterName,
                                    date: att.date,
                                    clockIn: String(att.clockIn || "").replace(/\s*WIB/i, "").replace(/\./g, ":").trim(),
                                    clockOut:
                                      att.clockOut && att.clockOut !== "Belum"
                                        ? String(att.clockOut).replace(/\s*WIB/i, "").replace(/\./g, ":").trim()
                                        : "Belum",
                                  })
                                }
                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-bold cursor-pointer"
                              >
                                Edit Jam
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          
          {/* =========================================================================
              TAB: KOMISI CAPSTER (PRIBADI UNTUK CAPSTER, LEADERBOARD UNTUK OWNER/SUPER ADMIN)
          ========================================================================= */}
          {activeTab === "commissions" && (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-lg font-bold text-neutral-900">
                      {user.role === "capster" ? "Perolehan Komisi Saya" : "Laporan Komisi Seluruh Capster"}
                    </h3>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider ${
                        user.role === "super_admin"
                          ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                          : "bg-zinc-100 text-zinc-700 border border-zinc-200"
                      }`}
                    >
                      {user.role === "super_admin" ? "Semua Cabang (Super Admin)" : user.branchName}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    {user.role === "capster"
                      ? `Transparansi bagi hasil resmi Monokrom Hair Studio: 40% dari total jasa layanan potong & treatment + 10% dari penjualan produk retail styling.`
                      : "Rekapitulasi komisi seluruh capster di Studio 1 dan Studio 2 berdasarkan transaksi kasir resmi."}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("payroll")}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] transition-all shadow-xs cursor-pointer flex items-center gap-2"
                  >
                    <span>{user.role === "capster" ? "Buka Slip Gaji" : "Lihat Rekap Payroll"}</span>
                  </button>
                </div>
              </div>

              {/* Commission Formula Rules Banner */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-blue-600 block">
                      KOMISI JASA, TREATMENT &amp; LEMBUR
                    </span>
                    <h4 className="text-lg font-bold text-slate-900 mt-1">Komisi Jasa &amp; Treatment</h4>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Dihitung otomatis dari aturan komisi jasa/treatment tiap capster + komisi lembur di luar jam operasional.
                    </p>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-blue-600 block">
                      INSENTIF PENJUALAN PRODUK
                    </span>
                    <h4 className="text-lg font-bold text-slate-900 mt-1">Sesuai Profil Capster</h4>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Bonus penjualan Pomade, Matte Clay, Hair Powder, &amp; produk retail (persen atau nominal tetap).
                    </p>
                  </div>
                </div>
              </div>

              {/* Commission Summary Table / Cards per Capster */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      {user.role === "capster" ? `Rincian Perolehan Komisi: ${user.name}` : "Tabel Rekapitulasi Komisi Capster"}
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      Periode: {payrollPeriodLabel} • Sinkronisasi Real-Time dengan Slip Gaji &amp; POS
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">ID &amp; Capster</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5 text-right">Komisi Jasa &amp; Treatment</th>
                        <th className="p-3.5 text-right">Komisi Lembur Jasa</th>
                        <th className="p-3.5 text-right">Insentif Produk</th>
                        <th className="p-3.5 text-right font-bold text-slate-900">Total Komisi</th>
                        <th className="p-3.5 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payrollComputedRows.map((row) => {
                          const c = row.capster;
                          return (
                            <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="p-3.5">
                                <div className="flex flex-col">
                                  <span className="font-bold text-slate-900">{c.name}</span>
                                  <span className="font-mono text-[10px] text-slate-500">{c.id} • {c.role}</span>
                                </div>
                              </td>
                              <td className="p-3.5 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-xl text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                  {c.branchId === "cabang1" ? "Studio 1 (Syeh Quro)" : "Studio 2 (Telukjambe)"}
                                </span>
                              </td>
                              <td className="p-3.5 text-right font-semibold text-emerald-700">
                                Rp {row.treatmentComm.toLocaleString("id-ID")}
                              </td>
                              <td className="p-3.5 text-right font-semibold text-amber-700">
                                Rp {row.serviceComm.toLocaleString("id-ID")}
                              </td>
                              <td className="p-3.5 text-right font-semibold text-blue-700">
                                Rp {row.prodComm.toLocaleString("id-ID")}
                              </td>
                              <td className="p-3.5 text-right font-bold text-sm text-slate-950">
                                Rp {row.totalComm.toLocaleString("id-ID")}
                              </td>
                              <td className="p-3.5 text-center whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPayrollSlip({
                                      capsterId: c.id,
                                      capsterName: c.name,
                                      branchName: c.branchName,
                                      position: c.role,
                                      attendanceDays: row.daysPresent,
                                      basePayPerDay: row.baseDaily,
                                      basePayTotal: row.totalBasePay,
                                      basePayNet: row.basePayNet,
                                      takeHomePay: row.takeHomePay,
                                      excessLeaveDays: row.excessLeaveDays,
                                      absenceDeduction: row.absenceDeduction,
                                      monthlyLeaveLimit: row.effectiveLeaveLimit,
                                      lateDaysCount: row.lateDaysCount,
                                      lateTotalBlocks: row.lateTotalBlocks,
                                      lateDeduction: row.lateDeduction,
                                      serviceCount: 0,
                                      serviceOmset: 0,
                                      serviceCommission: row.serviceComm,
                                      treatmentCommission: row.treatmentComm,
                                      productCount: 0,
                                      productOmset: 0,
                                      productCommission: row.prodComm,
                                      totalCommission: row.totalComm,
                                      kasbonDeduction: row.approvedKasbon,
                                    });
                                  }}
                                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-semibold cursor-pointer shadow-xs"
                                >
                                  Slip Gaji
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB: PAYROLL & SLIP GAJI CAPSTER
          ========================================================================= */}
          {activeTab === "payroll" && (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-lg font-bold text-neutral-900">
                      {user.role === "capster" ? "Slip Gaji & Payroll Saya" : "Laporan Payroll Penggajian Seluruh Capster"}
                    </h3>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider ${
                        user.role === "super_admin"
                          ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                          : "bg-zinc-100 text-zinc-700 border border-zinc-200"
                      }`}
                    >
                      {user.role === "super_admin" ? "Semua Cabang (Super Admin)" : user.branchName}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    Periode: <strong>{payrollPeriodLabel}</strong> • Take Home Pay = Gaji Pokok + Komisi Lembur, Treatment &amp; Produk - Potongan Kasbon &amp; Kelebihan Libur.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Calendar-Style Month & Year Picker */}
                  <div className="relative">
                    <div className="inline-flex items-center bg-white border border-slate-200 rounded-xl shadow-xs p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (payrollSelectedMonth === 1) {
                            setPayrollSelectedMonth(12);
                            setPayrollSelectedYear((y) => y - 1);
                          } else {
                            setPayrollSelectedMonth((m) => m - 1);
                          }
                        }}
                        title="Bulan Sebelumnya"
                        className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsPayrollPickerOpen((prev) => !prev)}
                        className="px-3 py-1.5 flex items-center gap-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                      >
                        <svg className="w-4 h-4 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        <span>{payrollPeriodLabel}</span>
                        <svg className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isPayrollPickerOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (payrollSelectedMonth === 12) {
                            setPayrollSelectedMonth(1);
                            setPayrollSelectedYear((y) => y + 1);
                          } else {
                            setPayrollSelectedMonth((m) => m + 1);
                          }
                        }}
                        title="Bulan Berikutnya"
                        className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                    </div>

                    {isPayrollPickerOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setIsPayrollPickerOpen(false)}
                        />
                        <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 p-4 space-y-3">
                          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                            <button
                              type="button"
                              onClick={() => setPayrollSelectedYear((y) => y - 1)}
                              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                              </svg>
                            </button>
                            <span className="text-sm font-bold text-slate-900 font-mono">
                              {payrollSelectedYear}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPayrollSelectedYear((y) => y + 1)}
                              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                              </svg>
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            {MONTH_NAMES_ID.map((mName, idx) => {
                              const mNum = idx + 1;
                              const isSelected = payrollSelectedMonth === mNum;
                              const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
                              const isCurrentMonth =
                                nowWib.getUTCFullYear() === payrollSelectedYear &&
                                nowWib.getUTCMonth() + 1 === mNum;
                              return (
                                <button
                                  key={mName}
                                  type="button"
                                  onClick={() => {
                                    setPayrollSelectedMonth(mNum);
                                    setIsPayrollPickerOpen(false);
                                  }}
                                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                    isSelected
                                      ? "bg-blue-600 text-white shadow-xs"
                                      : isCurrentMonth
                                      ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
                                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                  }`}
                                >
                                  {mName.slice(0, 3)}
                                </button>
                              );
                            })}
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => {
                                const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
                                setPayrollSelectedYear(nowWib.getUTCFullYear());
                                setPayrollSelectedMonth(nowWib.getUTCMonth() + 1);
                                setIsPayrollPickerOpen(false);
                              }}
                              className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                            >
                              Bulan Ini
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsPayrollPickerOpen(false)}
                              className="text-[11px] font-medium text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              Tutup
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsPayrollRecapOpen(true)}
                    className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                  >
                    Cetak Rekap Bulanan
                  </button>
                </div>
              </div>

              {/* Payroll Cards / Tables */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {payrollComputedRows.map((row) => {
                  const c = row.capster;
                  return (
                      <div key={c.id} className="bg-white rounded-xl border border-zinc-200 p-5 shadow-xs flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between">
                            <div>
                              <span className="font-mono text-[10px] font-bold text-neutral-400 block">{c.id}</span>
                              <h4 className="font-bold text-base text-neutral-900 font-serif">{c.name}</h4>
                              <p className="text-[11px] text-neutral-500">{c.role} • {c.branchName}</p>
                            </div>
                            <div className="text-right space-y-1">
                              <span className="px-2 py-0.5 rounded-xl text-[10px] font-bold bg-neutral-100 text-neutral-700 block">
                                {payrollPeriodLabel}
                              </span>
                              {row.paidRecord && (
                                <span className="px-2 py-0.5 rounded-xl text-[10px] font-bold bg-zinc-100 text-zinc-800 border border-zinc-200 block">
                                  Sudah Dibayar
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 pt-3 border-t border-neutral-100 space-y-2 text-xs">
                            <div className="flex justify-between text-neutral-600">
                              <span>Gaji Pokok Bulanan ({row.daysPresent} hari hadir):</span>
                              <span className="font-medium">Rp {row.totalBasePay.toLocaleString("id-ID")}</span>
                            </div>
                            <div className="flex justify-between text-neutral-600">
                              <span>Komisi Lembur Jasa (Luar Jam Kerja):</span>
                              <span className="font-medium text-amber-700">Rp {row.serviceComm.toLocaleString("id-ID")}</span>
                            </div>
                            <div className="flex justify-between text-neutral-600">
                              <span>Komisi Jasa &amp; Treatment:</span>
                              <span className="font-medium text-emerald-700">Rp {row.treatmentComm.toLocaleString("id-ID")}</span>
                            </div>
                            <div className="flex justify-between text-neutral-600">
                              <span>Insentif Penjualan Produk:</span>
                              <span className="font-medium text-emerald-700">Rp {row.prodComm.toLocaleString("id-ID")}</span>
                            </div>
                            {row.approvedKasbon > 0 && (
                              <div className="flex justify-between text-rose-600 font-medium">
                                <span>Potongan Kasbon Terbayar:</span>
                                <span>-Rp {row.approvedKasbon.toLocaleString("id-ID")}</span>
                              </div>
                            )}
                            <div className="flex justify-between text-neutral-600 pt-1 border-t border-dashed border-neutral-200">
                              <span>
                                Sisa Jatah Libur ({row.absentDaysThisMonth}x absen
                                {row.carriedOverLeave > 0 ? `, +${row.carriedOverLeave} akumulasi` : ""}):
                              </span>
                              <span className={`font-bold ${row.remainingLeaveDays === 0 ? "text-rose-600" : "text-neutral-900"}`}>
                                {row.remainingLeaveDays} / {row.effectiveLeaveLimit} hari
                              </span>
                            </div>
                            {row.absenceDeduction > 0 && (
                              <div className="flex justify-between text-rose-600 font-medium">
                                <span>Potongan Kelebihan Libur ({row.excessLeaveDays} hari):</span>
                                <span>-Rp {row.absenceDeduction.toLocaleString("id-ID")}</span>
                              </div>
                            )}
                            {row.lateDeduction > 0 && (
                              <div className="flex justify-between text-rose-600 font-medium">
                                <span>Potongan Keterlambatan ({row.lateDaysCount} hr • {row.lateTotalBlocks} blok):</span>
                                <span>-Rp {row.lateDeduction.toLocaleString("id-ID")}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-neutral-200 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div>
                              <span className="text-[10px] uppercase font-bold text-neutral-400 block">TAKE HOME PAY</span>
                              <span className="text-lg font-bold font-serif text-neutral-950">
                                Rp {row.takeHomePay.toLocaleString("id-ID")}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {user.role === "super_admin" && !row.paidRecord && (
                                <button
                                  type="button"
                                  disabled={isPayingCapsterId === c.id}
                                  onClick={() => handleMarkPayrollPaid(row)}
                                  className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-zinc-200 text-[11px] font-bold shadow-xs cursor-pointer disabled:opacity-50"
                                >
                                  {isPayingCapsterId === c.id ? "..." : "Sudah Bayar"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPayrollSlip({
                                    capsterId: c.id,
                                    capsterName: c.name,
                                    branchName: c.branchName,
                                    position: c.role,
                                    periodLabel: payrollPeriodLabel,
                                    isPaid: Boolean(row.paidRecord),
                                    attendanceDays: row.daysPresent,
                                    basePayPerDay: row.baseDaily,
                                    basePayTotal: row.totalBasePay,
                                    basePayNet: row.basePayNet,
                                    takeHomePay: row.takeHomePay,
                                    serviceCount: 0,
                                    serviceOmset: 0,
                                    serviceCommission: row.serviceComm,
                                    productCount: 0,
                                    productOmset: 0,
                                    productCommission: row.prodComm,
                                    treatmentCommission: row.treatmentComm,
                                    totalCommission: row.totalComm,
                                    kasbonDeduction: row.approvedKasbon,
                                    absenceDeduction: row.absenceDeduction,
                                    lateDaysCount: row.lateDaysCount,
                                    lateTotalBlocks: row.lateTotalBlocks,
                                    lateDeduction: row.lateDeduction,
                                    excessLeaveDays: row.excessLeaveDays,
                                    remainingLeaveDays: row.remainingLeaveDays,
                                    monthlyLeaveLimit: row.effectiveLeaveLimit,
                                    carriedOverLeave: row.carriedOverLeave,
                                  });
                                }}
                                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                              >
                                Lihat Slip
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB: KODE PROMO & VOUCHER DISKON (SUPER ADMIN MANAGEMENT)
          ========================================================================= */}
          {activeTab === "promos" && user.role === "super_admin" && (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-lg font-bold text-neutral-900">
                      Sistem Kode Promo &amp; Voucher Diskon
                    </h3>
                    <span className="bg-zinc-100 text-zinc-800 border border-zinc-200 text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider">
                      Super Admin Saja
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    Atur program promosi, diskon persentase, potongan harga khusus, atau kupon voucher studio yang otomatis terintegrasi dengan mesin Kasir POS.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddPromoModalOpen(true)}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] transition-all shadow-xs cursor-pointer flex items-center gap-2"
                  >
                    <span>+ Buat Kode Promo Baru</span>
                  </button>
                </div>
              </div>

              {/* Promo Quick Stats */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL KODE PROMO AKTIF
                  </span>
                  <div className="text-2xl font-bold text-emerald-600 mt-2 font-serif">
                    {promoList.filter((p) => p.isActive).length} Voucher
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    Siap digunakan pelanggan di kasir studio
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL KLAIM VOUCHER DIGUNAKAN
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-2 font-serif">
                    {promoList.reduce((acc, p) => acc + p.usedCount, 0)}x Klaim
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    Pelanggan terbantu promo hemat
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    CAKUPAN PROMO CABANG
                  </span>
                  <div className="text-2xl font-bold text-indigo-600 mt-2 font-serif">
                    Studio 1 &amp; Studio 2
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    Dapat dispesifikasikan per cabang atau global
                  </span>
                </div>
              </div>

              {/* Promo Code Table */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-neutral-900">
                      Daftar Kode Promo &amp; Voucher Diskon
                    </h4>
                    <span className="text-[11px] text-neutral-500">
                      Menampilkan {promoList.length} voucher promosi resmi
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">Kode Voucher</th>
                        <th className="p-3.5">Nama Promosi</th>
                        <th className="p-3.5">Nilai Diskon</th>
                        <th className="p-3.5">Min. Belanja</th>
                        <th className="p-3.5">Berlaku Di Cabang</th>
                        <th className="p-3.5">Batas Kadaluarsa</th>
                        <th className="p-3.5 text-center">Dipakai</th>
                        <th className="p-3.5 text-center">Status</th>
                        <th className="p-3.5 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {promoList.map((p) => (
                        <tr key={p.id} className="hover:bg-neutral-50/70 transition-colors">
                          <td className="p-3.5">
                            <span className="px-2.5 py-1 bg-neutral-950 text-white font-mono font-bold rounded-xl text-xs tracking-wider">
                              {p.code}
                            </span>
                          </td>
                          <td className="p-3.5 font-semibold text-neutral-900">
                            {p.title}
                          </td>
                          <td className="p-3.5 font-bold text-emerald-700">
                            {p.type === "percentage"
                              ? p.maxDiscount && p.maxDiscount > 0
                                ? `${p.discountValue}% (Maks Rp ${p.maxDiscount.toLocaleString("id-ID")})`
                                : `${p.discountValue}% (Tanpa Batas)`
                              : `Potongan Rp ${p.discountValue.toLocaleString("id-ID")}`}
                          </td>
                          <td className="p-3.5 text-neutral-600">
                            Rp {p.minOrder.toLocaleString("id-ID")}
                          </td>
                          <td className="p-3.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                p.branchId === "all"
                                  ? "bg-purple-100 text-purple-900 border border-purple-200"
                                  : p.branchId === "cabang1"
                                  ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                  : "bg-indigo-100 text-indigo-900 border border-indigo-200"
                              }`}
                            >
                              {p.branchId === "all"
                                ? "Semua Studio"
                                : p.branchId === "cabang1"
                                ? "Studio 1 (Syeh Quro)"
                                : "Studio 2 (Telukjambe)"}
                            </span>
                          </td>
                          <td className="p-3.5 text-neutral-500 whitespace-nowrap">
                            {p.validUntil}
                          </td>
                          <td className="p-3.5 text-center font-bold text-neutral-800">
                            {p.usedCount}x
                          </td>
                          <td className="p-3.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                p.isActive
                                  ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                  : "bg-neutral-100 text-neutral-600"
                              }`}
                            >
                              {p.isActive ? "Aktif" : "Nonaktif"}
                            </span>
                          </td>
                          <td className="p-3.5 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleTogglePromoStatus(p.id)}
                                className={`px-2 py-1 rounded-xl text-[10px] font-bold cursor-pointer ${
                                  p.isActive
                                    ? "bg-neutral-100 hover:bg-neutral-200 text-neutral-700"
                                    : "bg-blue-600 hover:bg-blue-700 text-white"
                                }`}
                              >
                                {p.isActive ? "Matikan" : "Aktifkan"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePromo(p.id)}
                                className="px-2 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-xl text-[10px] font-bold cursor-pointer"
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}


          
          {/* =========================================================================
              TAB: PENILAIAN & ULASAN CAPSTER (RATING & FEEDBACK PELANGGAN)
          ========================================================================= */}
          {activeTab === "general" && user.role === "super_admin" && (
            <form onSubmit={handleSaveStudioSettings} className="space-y-5 max-w-6xl">
              {/* Header */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Pengaturan General
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Atur jam operasional, hari libur, aturan SDM/kasbon, loyalty, dan kontak WhatsApp cabang.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold self-start sm:self-auto">
                  Konfigurasi Pusat
                </span>
              </div>

              {/* 2-Column Desaka Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Column (8 cols): 3 Grouped White Cards */}
                <div className="lg:col-span-8 space-y-5">
                  {/* Card 1: Jam Operasional Studio */}
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h4 className="text-sm font-bold text-slate-900">
                        Jam Operasional Studio
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Menentukan batas keterlambatan absen masuk dan perhitungan komisi lembur di POS.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Jadwal Absen Awal (Jam Buka) *
                        </label>
                        <input
                          type="time"
                          value={studioSettings.attendanceStartTime}
                          onChange={(e) =>
                            setStudioSettings((prev) => ({ ...prev, attendanceStartTime: e.target.value }))
                          }
                          required
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                        />
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          Lewat jam ini tercatat <span className="font-semibold text-rose-600">Terlambat</span>; transaksi sebelum jam ini dihitung <span className="font-semibold text-amber-700">Lembur</span>.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Jadwal Absen Akhir (Jam Tutup) *
                        </label>
                        <input
                          type="time"
                          value={studioSettings.attendanceEndTime}
                          onChange={(e) =>
                            setStudioSettings((prev) => ({ ...prev, attendanceEndTime: e.target.value }))
                          }
                          required
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                        />
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          Transaksi POS pada/setelah jam ini masuk ke <span className="font-semibold text-amber-700">Komisi Lembur Jasa</span>.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Jadwal Tutup / Libur Barbershop (Terpisah & Rapi) */}
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          Jadwal Tutup / Libur Barbershop
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Pada tanggal libur, customer tidak bisa booking dan capster tidak terkena potongan libur.
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-semibold self-start sm:self-auto">
                        {(studioSettings.closedDates || []).length} Tanggal Tutup
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={newClosedDateInput}
                        onChange={(e) => setNewClosedDateInput(e.target.value)}
                        className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newClosedDateInput) return;
                          setStudioSettings((prev) => ({
                            ...prev,
                            closedDates: Array.from(new Set([...(prev.closedDates || []), newClosedDateInput])).sort(),
                          }));
                          setNewClosedDateInput("");
                        }}
                        className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                      >
                        + Tambah Tanggal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const todayYmd = getWibYmdOffset(0);
                          setStudioSettings((prev) => ({
                            ...prev,
                            closedDates: Array.from(new Set([...(prev.closedDates || []), todayYmd])).sort(),
                          }));
                        }}
                        className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Tutup Hari Ini
                      </button>
                    </div>

                    {(studioSettings.closedDates || []).length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
                        {(studioSettings.closedDates || []).map((dStr) => {
                          const [cy, cm, cd] = dStr.split("-").map(Number);
                          const formattedDate =
                            cy && cm && cd
                              ? new Date(Date.UTC(cy, cm - 1, cd, 12, 0, 0)).toLocaleDateString("id-ID", {
                                  weekday: "short",
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                  timeZone: "UTC",
                                })
                              : dStr;
                          return (
                            <div
                              key={dStr}
                              className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <span className="text-xs font-bold text-slate-900 block truncate">
                                  {formattedDate}
                                </span>
                                <span className="text-[10px] font-mono text-rose-700 block">
                                  {dStr} • Tutup
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setStudioSettings((prev) => ({
                                    ...prev,
                                    closedDates: (prev.closedDates || []).filter((x) => x !== dStr),
                                  }))
                                }
                                title="Hapus tanggal libur"
                                className="w-7 h-7 rounded-lg bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold text-sm flex items-center justify-center flex-shrink-0 cursor-pointer transition-colors"
                              >
                                ×
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-[11px] text-slate-400">
                        Belum ada tanggal tutup/libur yang dijadwalkan.
                      </div>
                    )}
                  </div>

                  {/* Card 2: Aturan SDM, Absensi & Kasbon */}
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h4 className="text-sm font-bold text-slate-900">
                        Aturan SDM, Potongan &amp; Kasbon
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Pengaturan jatah libur bulanan, potongan keterlambatan, dan batas maksimal kasbon.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Jatah Libur / Izin per Bulan (Hari) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={31}
                          value={studioSettings.monthlyLeaveLimit}
                          onChange={(e) =>
                            setStudioSettings((prev) => ({
                              ...prev,
                              monthlyLeaveLimit: Math.max(0, Math.min(31, Number(e.target.value) || 0)),
                            }))
                          }
                          required
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                        />
                        <label className="mt-2.5 flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={studioSettings.accumulateLeaveEnabled}
                            onChange={(e) =>
                              setStudioSettings((prev) => ({
                                ...prev,
                                accumulateLeaveEnabled: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                          />
                          <span>Akumulasikan sisa jatah libur ke bulan berikutnya</span>
                        </label>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Potongan Kelebihan Libur (Otomatis)
                        </label>
                        <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900">
                          Gaji Pokok ÷ 30 / hari
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          Setiap hari tidak absen di atas <span className="font-semibold text-slate-800">{studioSettings.monthlyLeaveLimit} hari/bulan</span> otomatis memotong gaji harian (<span className="font-semibold text-slate-800">Gaji Pokok ÷ 30</span>).
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Potongan Terlambat (% Gaji Harian / 3 Jam) *
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={studioSettings.latePenaltyPercent}
                            onChange={(e) =>
                              setStudioSettings((prev) => ({
                                ...prev,
                                latePenaltyPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                              }))
                            }
                            required
                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                          />
                          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">% / blok</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          Gaji harian = Gaji Pokok ÷ 30. Isi 0 untuk menonaktifkan.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Maksimal Kasbon per Capster (Rp) *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatRibuan(studioSettings.maxKasbonAmount)}
                          onChange={(e) =>
                            setStudioSettings((prev) => ({
                              ...prev,
                              maxKasbonAmount: parseRibuan(e.target.value),
                            }))
                          }
                          placeholder="500.000"
                          required
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                        />
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          Batas total kasbon aktif (Menunggu / Disetujui) per capster.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Loyalty & WhatsApp Cabang */}
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h4 className="text-sm font-bold text-slate-900">
                        Loyalty Pelanggan &amp; Kontak WhatsApp Cabang
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Atur jumlah cap kartu loyalty dan nomor WhatsApp tujuan konfirmasi booking tiap cabang.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Target Loyalty Card (Gratis 1x Cukur Setelah X Kali) *
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={studioSettings.loyaltyTargetCuts}
                          onChange={(e) =>
                            setStudioSettings((prev) => ({
                              ...prev,
                              loyaltyTargetCuts: Math.max(1, Number(e.target.value) || 1),
                            }))
                          }
                          required
                          className="w-28 px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                        />
                        <span className="text-xs text-slate-600">
                          kali cukur = Gratis 1x cukur (lalu reset ke 0)
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          No. WhatsApp Studio 1 (Syeh Quro)
                        </label>
                        <input
                          type="tel"
                          value={studioSettings.whatsappCabang1}
                          onChange={(e) =>
                            setStudioSettings((prev) => ({
                              ...prev,
                              whatsappCabang1: e.target.value,
                            }))
                          }
                          placeholder="Contoh: 081234567890"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          No. WhatsApp Studio 2 (Telukjambe)
                        </label>
                        <input
                          type="tel"
                          value={studioSettings.whatsappCabang2}
                          onChange={(e) =>
                            setStudioSettings((prev) => ({
                              ...prev,
                              whatsappCabang2: e.target.value,
                            }))
                          }
                          placeholder="Contoh: 081234567890"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column (4 cols): Ringkasan & Tombol Simpan (Desaka Style) */}
                <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-4">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
                    <h4 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
                      Ringkasan Aturan Aktif
                    </h4>
                    <div className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Jam Operasional</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {studioSettings.attendanceStartTime} – {studioSettings.attendanceEndTime} WIB
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Target Loyalty</span>
                        <span className="font-semibold text-slate-900">
                          {studioSettings.loyaltyTargetCuts}x Cukur Gratis 1x
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Maksimal Kasbon</span>
                        <span className="font-mono font-semibold text-blue-600">
                          Rp {studioSettings.maxKasbonAmount.toLocaleString("id-ID")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Jatah Libur</span>
                        <span className="font-semibold text-slate-900">
                          {studioSettings.monthlyLeaveLimit} hari/bulan
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Denda Libur</span>
                        <span className="font-semibold text-slate-900">
                          Gaji Pokok ÷ 30 / hari
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Denda Terlambat</span>
                        <span className="font-semibold text-slate-900">
                          {studioSettings.latePenaltyPercent}% / 3 jam
                        </span>
                      </div>
                    </div>
                    <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-[11px] text-blue-900 leading-relaxed">
                      Absen lewat <strong>{studioSettings.attendanceStartTime} WIB</strong> tercatat terlambat. Transaksi di luar jam operasional dihitung bonus komisi lembur.
                    </div>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-2.5">
                    <button
                      type="submit"
                      disabled={isSavingSettings}
                      className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer transition-colors disabled:opacity-50"
                    >
                      {isSavingSettings ? "Menyimpan..." : "Simpan Pengaturan General"}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {activeTab === "diagnostics" && user.role === "super_admin" && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-serif text-lg font-bold text-neutral-900">
                    Monitoring Error &amp; Heartbeat POS (Khusus Super Admin)
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Pantau error client-side, timeout API, dan status koneksi perangkat kasir secara jarak jauh.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingSettings}
                    onClick={async () => {
                      const nextEnabled = !studioSettings.diagnosticsHeartbeatEnabled;
                      const nextPayload = { ...studioSettings, diagnosticsHeartbeatEnabled: nextEnabled };
                      setIsSavingSettings(true);
                      try {
                        const res = await fetch("/api/settings", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify(nextPayload),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) {
                          showToast(data.error || "Gagal mengubah status heartbeat.", "error");
                          return;
                        }
                        const saved = data.settings || nextPayload;
                        setStudioSettings(saved);
                        setLastSavedStudioSettings(saved);
                        showToast(
                          nextEnabled
                            ? "Heartbeat diagnostik DIAKTIFKAN untuk seluruh perangkat."
                            : "Heartbeat diagnostik DINONAKTIFKAN."
                        );
                      } catch {
                        showToast("Koneksi gagal saat mengubah status heartbeat.", "error");
                      } finally {
                        setIsSavingSettings(false);
                      }
                    }}
                    className={`px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 ${
                      studioSettings.diagnosticsHeartbeatEnabled
                        ? "bg-zinc-100 text-zinc-800 border border-zinc-200 hover:bg-emerald-200"
                        : "bg-zinc-200 text-zinc-800 hover:bg-amber-200"
                    }`}
                  >
                    {studioSettings.diagnosticsHeartbeatEnabled ? "Heartbeat: AKTIF" : "Heartbeat: NONAKTIF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => loadDiagnostics()}
                    disabled={diagLoading}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {diagLoading ? "Memuat..." : "Muat Ulang Data"}
                  </button>
                </div>
              </div>

              {/* Filters */}
              <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={diagFilterDate}
                    onChange={(e) => {
                      setDiagFilterDate(e.target.value);
                      loadDiagnostics({ date: e.target.value });
                    }}
                    className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-1">Kode Error</label>
                  <select
                    value={diagFilterCode}
                    onChange={(e) => {
                      setDiagFilterCode(e.target.value);
                      loadDiagnostics({ code: e.target.value });
                    }}
                    className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl bg-white"
                  >
                    <option value="all">Semua Kode</option>
                    <option value="POS-LOAD-001">POS-LOAD-001</option>
                    <option value="POS-API-001">POS-API-001</option>
                    <option value="POS-API-002">POS-API-002</option>
                    <option value="POS-NET-001">POS-NET-001</option>
                    <option value="POS-RENDER-001">POS-RENDER-001</option>
                    <option value="POS-CHUNK-001">POS-CHUNK-001</option>
                    <option value="POS-MEM-001">POS-MEM-001</option>
                    <option value="POS-UNKNOWN-001">POS-UNKNOWN-001</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-1">Cabang</label>
                  <select
                    value={diagFilterBranch}
                    onChange={(e) => {
                      setDiagFilterBranch(e.target.value);
                      loadDiagnostics({ branch: e.target.value });
                    }}
                    className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl bg-white"
                  >
                    <option value="all">Semua Cabang</option>
                    <option value="cabang1">cabang1 (Syeh Quro)</option>
                    <option value="cabang2">cabang2 (Telukjambe)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-1">Browser / OS</label>
                  <input
                    type="text"
                    value={diagFilterBrowser}
                    onChange={(e) => {
                      setDiagFilterBrowser(e.target.value);
                      loadDiagnostics({ browser: e.target.value });
                    }}
                    placeholder="Contoh: Chrome / Android"
                    className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl bg-white"
                  />
                </div>
              </div>

              {/* KPI Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm">
                  <span className="text-[10px] uppercase font-bold text-neutral-500">Total Error Hari Ini</span>
                  <div className="text-2xl font-serif font-bold text-neutral-950 mt-1">
                    {diagData?.summary.totalToday ?? 0}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm">
                  <span className="text-[10px] uppercase font-bold text-neutral-500">Pengguna Terdampak</span>
                  <div className="text-2xl font-serif font-bold text-neutral-950 mt-1">
                    {diagData?.summary.affectedUsers ?? 0}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm">
                  <span className="text-[10px] uppercase font-bold text-neutral-500">Sesi Heartbeat</span>
                  <div className="text-2xl font-serif font-bold text-neutral-950 mt-1">
                    {diagData?.heartbeats.length ?? 0}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm">
                  <span className="text-[10px] uppercase font-bold text-neutral-500">Kejadian Terakhir</span>
                  <div className="text-xs font-mono font-bold text-neutral-800 mt-2">
                    {diagData?.summary.lastIncidentAt
                      ? new Date(diagData.summary.lastIncidentAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) + " WIB"
                      : "-"}
                  </div>
                </div>
              </div>

              {/* Breakdown Grid */}
              {diagData && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                  {[
                    { title: "Per Kode Error", items: diagData.summary.byCode },
                    { title: "Per Browser / OS", items: diagData.summary.byBrowserOs },
                    { title: "Per Route", items: diagData.summary.byRoute },
                    { title: "Per Cabang", items: diagData.summary.byBranch },
                  ].map((grp) => (
                    <div key={grp.title} className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm">
                      <h4 className="font-bold text-[11px] uppercase tracking-wider text-neutral-500 mb-2">{grp.title}</h4>
                      {grp.items.length === 0 ? (
                        <p className="text-neutral-400 text-[11px]">Belum ada data.</p>
                      ) : (
                        <ul className="space-y-1">
                          {grp.items.slice(0, 6).map((it) => (
                            <li key={it.label} className="flex justify-between font-medium">
                              <span className="truncate pr-2">{it.label}</span>
                              <span className="font-mono font-bold">{it.count}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Heartbeats Table */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-neutral-200">
                  <h4 className="font-serif text-base font-bold text-neutral-900">Status Heartbeat Perangkat</h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px] uppercase font-semibold">
                      <tr>
                        <th className="p-3">User / Role</th>
                        <th className="p-3">Cabang</th>
                        <th className="p-3">Tab Aktif</th>
                        <th className="p-3">Browser / OS</th>
                        <th className="p-3">Status Indikasi</th>
                        <th className="p-3">Ping Terakhir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {!diagData || diagData.heartbeats.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-neutral-400">Belum ada heartbeat tercatat.</td>
                        </tr>
                      ) : (
                        diagData.heartbeats.map((hb) => (
                          <tr key={hb.sessionKey}>
                            <td className="p-3 font-mono font-bold">{hb.userId} ({hb.role})</td>
                            <td className="p-3">{hb.branchId}</td>
                            <td className="p-3 font-mono">{hb.activeTab}</td>
                            <td className="p-3">{hb.browser} • {hb.os}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded-xl text-[10px] font-bold ${
                                hb.inferredState.startsWith("Indikasi")
                                  ? "bg-rose-100 text-rose-800"
                                  : hb.inferredState === "Aktif"
                                  ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                  : "bg-neutral-100 text-neutral-700"
                              }`}>
                                {hb.inferredState}
                              </span>
                            </td>
                            <td className="p-3 text-neutral-500">
                              {hb.lastPingAt ? new Date(hb.lastPingAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) + " WIB" : "-"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Error Logs Table */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-neutral-200">
                  <h4 className="font-serif text-base font-bold text-neutral-900">Detail Laporan Error (Deduplicated)</h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px] uppercase font-semibold">
                      <tr>
                        <th className="p-3">ID &amp; Kode</th>
                        <th className="p-3">Pesan &amp; Endpoint</th>
                        <th className="p-3">User &amp; Cabang</th>
                        <th className="p-3">Browser / OS</th>
                        <th className="p-3 text-center">Jml</th>
                        <th className="p-3">Terakhir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {!diagData || diagData.logs.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-neutral-400">Belum ada error tercatat.</td>
                        </tr>
                      ) : (
                        diagData.logs.map((lg) => (
                          <tr key={lg.id} className="align-top">
                            <td className="p-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-xl bg-rose-100 text-rose-800 font-mono text-[10px] font-bold block w-fit">
                                {lg.errorCode}
                              </span>
                              <span className="font-mono text-[10px] text-neutral-400 block mt-1">{lg.id}</span>
                            </td>
                            <td className="p-3 max-w-md">
                              <div className="font-semibold text-neutral-900 break-words">{lg.message}</div>
                              <div className="text-[10px] font-mono text-neutral-500 mt-0.5">
                                {lg.route} {lg.endpoint ? `• ${lg.endpoint}` : ""} {lg.httpStatus ? `• HTTP ${lg.httpStatus}` : ""} {lg.durationMs ? `• ${lg.durationMs}ms` : ""}
                              </div>
                            </td>
                            <td className="p-3 whitespace-nowrap">
                              <span className="font-mono font-bold block">{lg.userId}</span>
                              <span className="text-[10px] text-neutral-500">{lg.role} • {lg.branchId}</span>
                            </td>
                            <td className="p-3 whitespace-nowrap">{lg.browser} • {lg.os}</td>
                            <td className="p-3 text-center font-mono font-bold">{lg.occurrenceCount}x</td>
                            <td className="p-3 whitespace-nowrap text-neutral-500">
                              {lg.lastSeenAt ? new Date(lg.lastSeenAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) + " WIB" : "-"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === "customers" && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-serif text-base font-bold text-neutral-900">
                    Manajemen Customer &amp; Kartu Loyalty Otomatis
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Transaksi POS paket Haircut biasa dengan nomor telepon otomatis menambah 1 cap loyalty customer.
                  </p>
                </div>
                <input
                  type="text"
                  value={customerSearchQuery}
                  onChange={(e) => setCustomerSearchQuery(e.target.value)}
                  placeholder="Cari nama atau no. telepon..."
                  className="px-3.5 py-2 border border-zinc-200 rounded-xl text-xs w-full sm:w-64 focus:outline-none"
                />
              </div>

              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">Nama Customer</th>
                        <th className="p-3.5">No. Telepon</th>
                        <th className="p-3.5">Cabang Terakhir</th>
                        <th className="p-3.5 text-center">Loyalty Cap (Cukur)</th>
                        <th className="p-3.5 text-right">Total Belanja</th>
                        <th className="p-3.5">Kunjungan Terakhir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {(() => {
                        const filtered = customerList.filter((c) => {
                          if (!customerSearchQuery.trim()) return true;
                          const q = customerSearchQuery.toLowerCase();
                          return (
                            c.name.toLowerCase().includes(q) ||
                            c.phone.toLowerCase().includes(q)
                          );
                        });
                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td colSpan={6} className="p-8 text-center text-xs font-semibold text-neutral-500">
                                Belum ada data customer loyalty. Input nomor telepon di kasir POS untuk mulai mencatat cap otomatis.
                              </td>
                            </tr>
                          );
                        }
                        return filtered.map((c) => (
                          <tr key={c.id} className="hover:bg-neutral-50">
                            <td className="p-3.5 font-bold text-neutral-900">{c.name}</td>
                            <td className="p-3.5 font-mono font-semibold text-neutral-800">{c.phone}</td>
                            <td className="p-3.5">{c.branchId === "cabang1" ? "Syeh Quro" : "Telukjambe"}</td>
                            <td className="p-3.5 text-center">
                              <div className="inline-flex flex-col items-center gap-1">
                                <span className="px-2.5 py-1 bg-neutral-950 text-white rounded-xl text-[11px] font-bold">
                                  {c.stampsCount} / {loyaltyTarget} Cap
                                </span>
                                {c.stampsCount >= loyaltyTarget && (
                                  <span className="px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-[10px] font-bold">
                                    Gratis Cukur Siap Klaim
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3.5 text-right font-bold text-neutral-900 font-serif">
                              Rp {c.totalSpent.toLocaleString("id-ID")}
                            </td>
                            <td className="p-3.5 text-[11px] text-neutral-600">{c.lastVisitAt}</td>
                          </tr>
                        ));
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === "reviews" && (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-lg font-bold text-neutral-900">
                      {user.role === "capster" ? "Penilaian & Rating Kinerja Saya" : "Rekapitulasi Penilaian Kinerja Seluruh Capster"}
                    </h3>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider ${
                        user.role === "super_admin"
                          ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                          : "bg-zinc-100 text-zinc-700 border border-zinc-200"
                      }`}
                    >
                      {user.role === "super_admin" ? "Semua Cabang (Super Admin)" : user.branchName}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    {user.role === "capster"
                      ? `Ulasan nyata dari pelanggan yang dilayani langsung oleh ${user.name}. Menjaga standar kerapian, teknik potongan, dan kepuasan pelanggan.`
                      : "Evaluasi kepuasan pelanggan dan audit performa capster di Studio 1 dan Studio 2."}
                  </p>
                </div>

                {user.role === "capster" && (
                  <div className="flex items-center gap-2 bg-neutral-900 text-white px-4 py-2.5 rounded-xl">
                    <span className="text-[10px] uppercase font-bold text-neutral-400">RATING RATA-RATA:</span>
                    <span className="font-serif font-bold text-base text-amber-400">
                      {reviewList.filter((r) => isSameCapster({ id: user.capsterId, name: user.name }, { capsterId: r.capsterId, capsterName: r.capsterName })).length > 0
                        ? (
                            reviewList
                              .filter((r) => isSameCapster({ id: user.capsterId, name: user.name }, { capsterId: r.capsterId, capsterName: r.capsterName }))
                              .reduce((acc, r) => acc + r.rating, 0) /
                            reviewList.filter((r) => isSameCapster({ id: user.capsterId, name: user.name }, { capsterId: r.capsterId, capsterName: r.capsterName })).length
                          ).toFixed(2)
                        : "0.0"}{" "}
                      / 5.0
                    </span>
                    <span className="text-[10px] text-neutral-300">(Sangat Memuaskan)</span>
                  </div>
                )}
              </div>

              {/* Review KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TOTAL ULASAN DITERIMA
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-2 font-serif">
                    {reviewList.filter((r) =>
                      user.role === "capster"
                        ? isSameCapster({ id: user.capsterId, name: user.name }, { capsterId: r.capsterId, capsterName: r.capsterName })
                        : true
                    ).length} Ulasan
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    100% Pelanggan Terverifikasi
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TINGKAT KEPUASAN (CSAT)
                  </span>
                  <div className="text-2xl font-bold text-emerald-600 mt-2 font-serif">
                    {reviewList.length > 0 ? "100% Puas" : "0%"}
                  </div>
                  <span className="text-xs text-neutral-500 mt-1 block">
                    Hasil potongan presisi &amp; pelayanan ramah
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500 block">
                    TAG TERPOPULER
                  </span>
                  <div className="flex flex-wrap gap-1 mt-2">
                    <span className="px-2 py-0.5 bg-neutral-100 text-neutral-800 rounded-xl text-[10px] font-bold">
                      Potongan Rapi
                    </span>
                    <span className="px-2 py-0.5 bg-neutral-100 text-neutral-800 rounded-xl text-[10px] font-bold">
                      Fade Halus
                    </span>
                    <span className="px-2 py-0.5 bg-neutral-100 text-neutral-800 rounded-xl text-[10px] font-bold">
                      Detail Tinggi
                    </span>
                  </div>
                </div>
              </div>

              {/* Review List Cards */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-neutral-900">
                      Ulasan &amp; Masukan Pelanggan
                    </h4>
                    <span className="text-[11px] text-neutral-500">
                      Menampilkan masukan langsung dari nota transaksi pelanggan
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 p-4 space-y-4">
                  {reviewList
                    .filter((r) =>
                      user.role === "capster"
                        ? isSameCapster({ id: user.capsterId, name: user.name }, { capsterId: r.capsterId, capsterName: r.capsterName })
                        : effectiveBranch === "all"
                        ? true
                        : r.branchId === effectiveBranch
                    )
                    .map((rev) => (
                      <div key={rev.id} className="pt-3 first:pt-0">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-neutral-900">{rev.customerName}</span>
                            <span className="text-[11px] text-neutral-400">• {rev.date}</span>
                            <span className="px-2 py-0.5 bg-amber-50 text-amber-900 border border-amber-200 rounded-xl text-[10px] font-bold">
                              Rating: {rev.rating} / 5.0
                            </span>
                          </div>
                          <span className="text-xs text-neutral-500">
                            Layanan: <strong className="text-neutral-800">{rev.serviceName}</strong> ({rev.capsterName})
                          </span>
                        </div>

                        <p className="text-xs text-neutral-700 mt-2 leading-relaxed bg-neutral-50 p-3 rounded-xl border border-neutral-100">
                          &ldquo;{rev.comment}&rdquo;
                        </p>

                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {rev.tags.map((tag, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 bg-neutral-100 text-neutral-600 rounded-xl text-[10px] font-medium"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}


          
          {/* =========================================================================
              TAB: MANAJEMEN CAPSTER (SUPER ADMIN — INLINE CRUD PAGE)
          ========================================================================= */}
          {activeTab === "capsters" && user.role === "super_admin" && (
            <div className="space-y-6">
              {capsterPageMode === "form" ? (
                /* INLINE PAGE DETAIL: TAMBAH / EDIT CAPSTER */
                <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                  <div className="p-5 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400 block">
                        {editingCapsterId ? `EDIT DATA CAPSTER • ${editingCapsterId}` : "PENDAFTARAN CAPSTER BARU"}
                      </span>
                      <h3 className="font-serif text-lg font-bold text-neutral-900 mt-0.5">
                        {editingCapsterId ? "Perbarui Data, KTP & Manajemen Gaji Capster" : "Formulir Pendaftaran & Penggajian Capster"}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCapsterPageMode("list");
                        setEditingCapsterId(null);
                      }}
                      className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] border border-zinc-200 cursor-pointer"
                    >
                      Kembali ke Daftar Capster
                    </button>
                  </div>

                  <form onSubmit={handleSaveCapster} className="p-6 space-y-5 text-xs">
                    {/* Identitas & Kontak */}
                    <div className="space-y-3">
                      <h4 className="text-[11px] uppercase font-bold tracking-wider text-neutral-500 border-b border-neutral-100 pb-1.5">
                        1. Identitas Pribadi &amp; Data KTP
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                            Nama Lengkap Capster *
                          </label>
                          <input
                            type="text"
                            required
                            value={newCapsterForm.name}
                            onChange={(e) =>
                              setNewCapsterForm({ ...newCapsterForm, name: e.target.value })
                            }
                            placeholder="Contoh: Andri Wijaya"
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                            Nomor KTP (NIK 16 Digit) *
                          </label>
                          <input
                            type="text"
                            required
                            value={newCapsterForm.nikKtp}
                            onChange={(e) =>
                              setNewCapsterForm({ ...newCapsterForm, nikKtp: e.target.value.replace(/\D/g, "").slice(0, 16) })
                            }
                            placeholder="Contoh: 3215011204950001"
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-mono focus:outline-none focus:border-neutral-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                            Nomor WhatsApp / HP *
                          </label>
                          <input
                            type="tel"
                            required
                            value={newCapsterForm.phone}
                            onChange={(e) =>
                              setNewCapsterForm({ ...newCapsterForm, phone: e.target.value })
                            }
                            placeholder="Contoh: 0812-3456-7890"
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                          Foto Profil Capster (Opsional — jika kosong tampil Logo Monokrom)
                        </label>
                        <div className="flex flex-wrap items-center gap-3 p-3 bg-neutral-50 border border-zinc-200 rounded-xl">
                          <img
                            src={newCapsterForm.photoUrl || "/images/monokromlogo.jpeg"}
                            alt="Preview Foto Capster"
                            className="w-14 h-14 object-cover rounded-xl border border-zinc-200 bg-white flex-shrink-0"
                          />
                          <div className="flex-1 min-w-[180px] space-y-1.5">
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  const img = new window.Image();
                                  img.onload = () => {
                                    const maxDim = 320;
                                    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                                    const canvas = document.createElement("canvas");
                                    canvas.width = Math.round(img.width * scale);
                                    canvas.height = Math.round(img.height * scale);
                                    const ctx = canvas.getContext("2d");
                                    if (ctx) {
                                      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                                      const compressed = canvas.toDataURL("image/jpeg", 0.8);
                                      setNewCapsterForm((prev) => ({ ...prev, photoUrl: compressed }));
                                    }
                                  };
                                  if (typeof reader.result === "string") img.src = reader.result;
                                };
                                reader.readAsDataURL(file);
                              }}
                              className="block w-full text-[11px] text-neutral-700 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-xl file:border-2 file:border-neutral-950 file:text-[11px] file:font-bold file:bg-white file:text-neutral-950 hover:file:bg-neutral-100 cursor-pointer"
                            />
                            {newCapsterForm.photoUrl && (
                              <button
                                type="button"
                                onClick={() => setNewCapsterForm((prev) => ({ ...prev, photoUrl: "" }))}
                                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                              >
                                Hapus Foto (Gunakan Logo Default)
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                          Alamat Tempat Tinggal Lengkap *
                        </label>
                        <textarea
                          rows={2}
                          required
                          value={newCapsterForm.address}
                          onChange={(e) =>
                            setNewCapsterForm({ ...newCapsterForm, address: e.target.value })
                          }
                          placeholder="Contoh: Jl. Syeh Quro No. 45, Karawang Wetan"
                          className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                        />
                      </div>
                    </div>

                    {/* Penempatan */}
                    <div className="space-y-3">
                      <h4 className="text-[11px] uppercase font-bold tracking-wider text-neutral-500 border-b border-neutral-100 pb-1.5">
                        2. Penempatan Cabang &amp; Posisi
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                            Penempatan Cabang Studio *
                          </label>
                          <select
                            value={newCapsterForm.branchId}
                            onChange={(e) =>
                              setNewCapsterForm({
                                ...newCapsterForm,
                                branchId: e.target.value as "cabang1" | "cabang2",
                              })
                            }
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-white"
                          >
                            <option value="cabang1">Studio 1 — Syeh Quro</option>
                            <option value="cabang2">Studio 2 — Telukjambe</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                            Posisi / Spesialisasi *
                          </label>
                          <select
                            value={newCapsterForm.role}
                            onChange={(e) =>
                              setNewCapsterForm({ ...newCapsterForm, role: e.target.value })
                            }
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-white"
                          >
                            <option value="Senior Barber">Senior Barber</option>
                            <option value="Master Barber">Master Barber</option>
                            <option value="Fade Specialist">Fade Specialist</option>
                            <option value="Colorist & Stylist">Colorist &amp; Stylist</option>
                            <option value="Junior Barber">Junior Barber</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Manajemen Gaji Bulanan */}
                    <div className="space-y-3">
                      <h4 className="text-[11px] uppercase font-bold tracking-wider text-neutral-500 border-b border-neutral-100 pb-1.5">
                        3. Manajemen Gaji Bulanan &amp; Komisi
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-neutral-50 p-4 rounded-xl border border-zinc-200">
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-600 mb-1">
                            Gaji Pokok Bulanan (Rp) *
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            required
                            value={formatRibuan(newCapsterForm.baseMonthlyPay)}
                            onChange={(e) =>
                              setNewCapsterForm({ ...newCapsterForm, baseMonthlyPay: parseRibuan(e.target.value) })
                            }
                            placeholder="1.300.000"
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white font-mono font-bold focus:outline-none focus:border-neutral-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-600 mb-1">
                            Komisi Lembur Jasa *
                          </label>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={newCapsterForm.serviceCommissionType}
                              onChange={(e) => {
                                const nextType = e.target.value as "percent" | "fixed";
                                setNewCapsterForm({
                                  ...newCapsterForm,
                                  serviceCommissionType: nextType,
                                  serviceCommissionRate: nextType === "percent" ? 40 : 15000,
                                });
                              }}
                              className="px-2 py-2 border border-zinc-200 rounded-xl text-[11px] font-bold bg-white focus:outline-none flex-shrink-0"
                            >
                              <option value="percent">%</option>
                              <option value="fixed">Rp</option>
                            </select>
                            <input
                              type="text"
                              inputMode="numeric"
                              required
                              value={
                                newCapsterForm.serviceCommissionType === "fixed"
                                  ? formatRibuan(newCapsterForm.serviceCommissionRate)
                                  : String(newCapsterForm.serviceCommissionRate)
                              }
                              onChange={(e) => {
                                const val =
                                  newCapsterForm.serviceCommissionType === "fixed"
                                    ? parseRibuan(e.target.value)
                                    : Math.min(100, Math.max(0, Number(e.target.value.replace(/\D/g, "") || 0)));
                                setNewCapsterForm({ ...newCapsterForm, serviceCommissionRate: val });
                              }}
                              placeholder={newCapsterForm.serviceCommissionType === "fixed" ? "15.000" : "40"}
                              className="flex-1 min-w-0 w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white font-mono font-bold focus:outline-none focus:border-neutral-900"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-neutral-600 mb-1">
                            Insentif Produk Retail *
                          </label>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={newCapsterForm.productCommissionType}
                              onChange={(e) => {
                                const nextType = e.target.value as "percent" | "fixed";
                                setNewCapsterForm({
                                  ...newCapsterForm,
                                  productCommissionType: nextType,
                                  productCommissionRate: nextType === "percent" ? 10 : 10000,
                                });
                              }}
                              className="px-2 py-2 border border-zinc-200 rounded-xl text-[11px] font-bold bg-white focus:outline-none flex-shrink-0"
                            >
                              <option value="percent">%</option>
                              <option value="fixed">Rp</option>
                            </select>
                            <input
                              type="text"
                              inputMode="numeric"
                              required
                              value={
                                newCapsterForm.productCommissionType === "fixed"
                                  ? formatRibuan(newCapsterForm.productCommissionRate)
                                  : String(newCapsterForm.productCommissionRate)
                              }
                              onChange={(e) => {
                                const val =
                                  newCapsterForm.productCommissionType === "fixed"
                                    ? parseRibuan(e.target.value)
                                    : Math.min(100, Math.max(0, Number(e.target.value.replace(/\D/g, "") || 0)));
                                setNewCapsterForm({ ...newCapsterForm, productCommissionRate: val });
                              }}
                              placeholder={newCapsterForm.productCommissionType === "fixed" ? "10.000" : "10"}
                              className="flex-1 min-w-0 w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white font-mono font-bold focus:outline-none focus:border-neutral-900"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Komisi Khusus per Treatment / Layanan */}
                    <div className="space-y-3">
                      <h4 className="text-[11px] uppercase font-bold tracking-wider text-neutral-500 border-b border-neutral-100 pb-1.5">
                        4. Komisi Khusus per Treatment (Rupiah per Kepala atau Persentase %)
                      </h4>
                      <p className="text-[11px] text-neutral-500">
                        Pilih layanan yang mendapat komisi khusus untuk capster ini. Cocok untuk hitungan per kepala (Rp) pada potong rambut atau persentase (%) pada coloring, bleaching, cornrow, dan braid box.
                      </p>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {packageList.map((pkg) => {
                          const existingRule = (newCapsterForm.treatmentCommissions || []).find(
                            (r) => r.serviceName === pkg.name
                          );
                          const isSelected = Boolean(existingRule);
                          return (
                            <div
                              key={pkg.id}
                              className={`p-3 rounded-xl border-2 transition-all min-w-0 ${
                                isSelected
                                  ? "border-neutral-950 bg-neutral-50"
                                  : "border-neutral-200 bg-white"
                              }`}
                            >
                              <label className="flex items-center justify-between gap-2 cursor-pointer">
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={(e) => {
                                      const current = newCapsterForm.treatmentCommissions || [];
                                      if (e.target.checked) {
                                        const isSpecial = /color|bleach|cornrow|braid|perm/i.test(pkg.name);
                                        setNewCapsterForm({
                                          ...newCapsterForm,
                                          treatmentCommissions: [
                                            ...current,
                                            {
                                              serviceName: pkg.name,
                                              type: isSpecial ? "percent" : "fixed",
                                              value: isSpecial ? 20 : 15000,
                                            },
                                          ],
                                        });
                                      } else {
                                        setNewCapsterForm({
                                          ...newCapsterForm,
                                          treatmentCommissions: current.filter(
                                            (r) => r.serviceName !== pkg.name
                                          ),
                                        });
                                      }
                                    }}
                                    className="w-4 h-4 accent-neutral-950 cursor-pointer flex-shrink-0"
                                  />
                                  <span className="text-xs font-bold text-neutral-900 truncate">
                                    {pkg.name}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono text-neutral-500 flex-shrink-0">
                                  Rp {pkg.price.toLocaleString("id-ID")}
                                </span>
                              </label>

                              {isSelected && existingRule && (
                                <div className="mt-2.5 pt-2 border-t border-neutral-200 flex items-center gap-2 min-w-0">
                                  <select
                                    value={existingRule.type}
                                    onChange={(e) => {
                                      const nextType = e.target.value as "percent" | "fixed";
                                      setNewCapsterForm({
                                        ...newCapsterForm,
                                        treatmentCommissions: (newCapsterForm.treatmentCommissions || []).map((r) =>
                                          r.serviceName === pkg.name
                                            ? {
                                                ...r,
                                                type: nextType,
                                                value: nextType === "percent" ? 20 : 15000,
                                              }
                                            : r
                                        ),
                                      });
                                    }}
                                    className="px-2 py-1.5 border border-zinc-200 rounded-xl text-[11px] font-bold bg-white focus:outline-none flex-shrink-0"
                                  >
                                    <option value="fixed">Rp / Kepala</option>
                                    <option value="percent">Persen (%)</option>
                                  </select>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={
                                      existingRule.type === "fixed"
                                        ? formatRibuan(existingRule.value)
                                        : String(existingRule.value)
                                    }
                                    onChange={(e) => {
                                      const numVal =
                                        existingRule.type === "fixed"
                                          ? parseRibuan(e.target.value)
                                          : Math.min(100, Math.max(0, Number(e.target.value.replace(/\D/g, "") || 0)));
                                      setNewCapsterForm({
                                        ...newCapsterForm,
                                        treatmentCommissions: (newCapsterForm.treatmentCommissions || []).map((r) =>
                                          r.serviceName === pkg.name ? { ...r, value: numVal } : r
                                        ),
                                      });
                                    }}
                                    placeholder={existingRule.type === "fixed" ? "15.000" : "20"}
                                    className="flex-1 min-w-0 w-full px-2.5 py-1.5 border border-zinc-200 rounded-xl text-xs font-mono font-bold bg-white focus:outline-none"
                                  />
                                  <span className="text-[11px] font-bold text-neutral-600 flex-shrink-0">
                                    {existingRule.type === "fixed" ? "Rp" : "%"}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-neutral-200 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCapsterPageMode("list");
                          setEditingCapsterId(null);
                        }}
                        className="px-4 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] cursor-pointer shadow-xs"
                      >
                        {editingCapsterId ? "Simpan Perubahan Data" : "Simpan & Terbitkan Akun"}
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                /* LIST VIEW */
                <>
                  {/* Header */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-serif text-lg font-bold text-neutral-900">
                          Manajemen Capster, KTP &amp; Gaji Bulanan
                        </h3>
                        <span className="bg-zinc-100 text-zinc-800 border border-zinc-200 text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider">
                          Super Admin Saja
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500 mt-1">
                        Kelola data lengkap KTP, alamat, gaji pokok bulanan, serta kredensial login otomatis untuk setiap capster.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={openAddCapsterPage}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] transition-all shadow-xs cursor-pointer flex items-center gap-2"
                      >
                        <span>+ Tambah Capster Baru</span>
                      </button>
                    </div>
                  </div>

                  {/* Newly Created Credential Alert Box */}
                  {createdCapsterCredential && (
                    <div className="bg-emerald-50 border-2 border-emerald-400 rounded-xl p-5 shadow-xs space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <span className="px-2 py-0.5 bg-emerald-600 text-white text-[10px] font-bold rounded-xl uppercase tracking-wider">
                            Akun Capster Berhasil Dibuat
                          </span>
                          <h4 className="font-serif text-base font-bold text-emerald-950 mt-1.5">
                            Kredensial Login Otomatis: {createdCapsterCredential.name}
                          </h4>
                          <p className="text-xs text-emerald-800">
                            Berikan data di bawah ini kepada capster agar dapat langsung login melalui perangkat HP/laptop pribadi serta digunakan untuk presensi di kasir studio.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCreatedCapsterCredential(null)}
                          className="text-emerald-700 hover:text-emerald-950 text-xs font-bold px-2 py-1 rounded-xl hover:bg-emerald-100 cursor-pointer"
                        >
                          Tutup
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white p-4 rounded-xl border border-emerald-200 text-xs">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-neutral-400 block">ID CAPSTER (ABSENSI)</span>
                          <span className="font-mono font-bold text-sm text-neutral-900">{createdCapsterCredential.id}</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-neutral-400 block">USERNAME LOGIN</span>
                          <span className="font-mono font-bold text-sm text-neutral-900">{createdCapsterCredential.username}</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-neutral-400 block">EMAIL ALTERNATIF</span>
                          <span className="font-mono font-bold text-xs text-neutral-700">{createdCapsterCredential.username}@monokrom.studio</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-neutral-400 block">PASSWORD LOGIN</span>
                          <span className="font-mono font-bold text-sm text-emerald-700">{createdCapsterCredential.password}</span>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            const text = `Akun Monokrom Hair Studio\nNama: ${createdCapsterCredential.name}\nID Capster: ${createdCapsterCredential.id}\nUsername: ${createdCapsterCredential.username}\nPassword: ${createdCapsterCredential.password}`;
                            navigator.clipboard?.writeText(text);
                            showToast("Kredensial login berhasil disalin ke clipboard!");
                          }}
                          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] cursor-pointer shadow-xs"
                        >
                          Salin Kredensial Login
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Registered Capsters Table */}
                  <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                    <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
                      <div>
                        <h4 className="font-serif text-sm font-bold text-neutral-900">
                          Daftar Akun &amp; ID Capster Terdaftar
                        </h4>
                        <span className="text-[11px] text-neutral-500">
                          Total {registeredCapsters.length} capster aktif di Studio 1 &amp; Studio 2
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                          <tr>
                            <th className="p-3.5">ID &amp; Nama Capster</th>
                            <th className="p-3.5">Cabang &amp; Posisi</th>
                            <th className="p-3.5">Data KTP (NIK) &amp; Alamat</th>
                            <th className="p-3.5">Gaji Bulanan &amp; Komisi</th>
                            <th className="p-3.5">Akun Login (User / Pass)</th>
                            <th className="p-3.5 text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {registeredCapsters
                            .filter((c) => (effectiveBranch === "all" ? true : c.branchId === effectiveBranch))
                            .map((c) => (
                              <tr key={c.id} className="hover:bg-neutral-50/70 transition-colors">
                                <td className="p-3.5">
                                  <span className="font-mono font-bold text-neutral-900 block">{c.id}</span>
                                  <span className="font-bold text-neutral-900 text-xs block">{c.name}</span>
                                  {c.phone && <span className="text-[10px] text-neutral-500 block">{c.phone}</span>}
                                </td>
                                <td className="p-3.5 whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-xl text-[10px] font-bold inline-block ${
                                      c.branchId === "cabang1"
                                        ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                        : "bg-indigo-100 text-indigo-900 border border-indigo-200"
                                    }`}
                                  >
                                    {c.branchName}
                                  </span>
                                  <span className="text-[11px] text-neutral-600 block mt-1">{c.role}</span>
                                </td>
                                <td className="p-3.5 max-w-xs">
                                  <span className="font-mono text-[11px] font-bold text-neutral-800 block">
                                    NIK: {c.nikKtp || "Belum diisi"}
                                  </span>
                                  <span className="text-[11px] text-neutral-500 block leading-snug mt-0.5">
                                    {c.address || "Alamat belum dilengkapi"}
                                  </span>
                                </td>
                                <td className="p-3.5 whitespace-nowrap">
                                  <span className="font-bold text-neutral-900 block">
                                    Rp {(c.baseMonthlyPay || 1300000).toLocaleString("id-ID")} / bulan
                                  </span>
                                  <span className="text-[10px] text-neutral-500 block">
                                    Lembur Jasa{" "}
                                    {c.serviceCommissionType === "fixed"
                                      ? `Rp ${(c.serviceCommissionRate || 0).toLocaleString("id-ID")}`
                                      : `${c.serviceCommissionRate ?? 40}%`}{" "}
                                    • Produk{" "}
                                    {c.productCommissionType === "fixed"
                                      ? `Rp ${(c.productCommissionRate || 0).toLocaleString("id-ID")}`
                                      : `${c.productCommissionRate ?? 10}%`}
                                  </span>
                                </td>
                                <td className="p-3.5 whitespace-nowrap">
                                  <span className="font-mono font-semibold text-neutral-900 block">
                                    User: {c.username || c.name.split(" ")[0].toLowerCase()}
                                  </span>
                                  <span className="font-mono text-emerald-700 font-bold block">
                                    Pass: {c.password || `${c.name.split(" ")[0].toLowerCase()}123`}
                                  </span>
                                </td>
                                <td className="p-3.5 text-center whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditCapsterPage(c)}
                                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-bold cursor-pointer"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCapster(c.id)}
                                      className="px-2.5 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-xl text-[10px] font-bold cursor-pointer"
                                    >
                                      Hapus
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          
          {/* =========================================================================
              TAB: MANAJEMEN PAKET LAYANAN (SUPER ADMIN -> TAMPIL DI POS & LANDING PAGE)
          ========================================================================= */}
          {activeTab === "packages" && user.role === "super_admin" && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-lg font-bold text-neutral-900">
                      Manajemen Paket Layanan Studio
                    </h3>
                    <span className="bg-zinc-100 text-zinc-800 border border-zinc-200 text-[10px] font-bold px-2.5 py-0.5 rounded-xl uppercase tracking-wider">
                      Sinkron POS &amp; Landing Page
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    Paket layanan yang ditambahkan di sini akan otomatis tampil pada menu kasir POS cabang dan daftar reservasi di Landing Page.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isAddPackageOpen) {
                      setNewPackageForm((prev) => ({
                        ...prev,
                        branchId: packageBranchFilter,
                      }));
                    }
                    setIsAddPackageOpen(!isAddPackageOpen);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] cursor-pointer"
                >
                  {isAddPackageOpen ? "Tutup Form" : "+ Tambah Paket Baru"}
                </button>
              </div>

              {/* Filter Cabang Paket Layanan */}
              <div className="bg-white px-4 py-3 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                    Filter Cabang:
                  </span>
                  {[
                    { id: "all" as const, label: "Semua Cabang", count: packageList.length },
                    {
                      id: "cabang1" as const,
                      label: "Studio 1 (Syeh Quro)",
                      count: packageList.filter(
                        (p) => !p.branchId || p.branchId === "all" || p.branchId === "cabang1"
                      ).length,
                    },
                    {
                      id: "cabang2" as const,
                      label: "Studio 2 (Telukjambe)",
                      count: packageList.filter(
                        (p) => !p.branchId || p.branchId === "all" || p.branchId === "cabang2"
                      ).length,
                    },
                  ].map((tab) => {
                    const active = packageBranchFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPackageBranchFilter(tab.id)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                          active
                            ? "bg-blue-600 text-white shadow-xs"
                            : "bg-slate-100 hover:bg-slate-200/80 text-slate-600"
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                            active ? "bg-blue-500 text-white" : "bg-white text-slate-600"
                          }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {isAddPackageOpen && (
                <form onSubmit={handleCreatePackage} className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm space-y-4 text-xs">
                  <h4 className="font-serif text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-2">
                    Buat Paket Layanan Baru
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Nama Paket Layanan *
                      </label>
                      <input
                        type="text"
                        required
                        value={newPackageForm.name}
                        onChange={(e) => setNewPackageForm({ ...newPackageForm, name: e.target.value })}
                        placeholder="Contoh: Signature Haircut & Style"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Cabang Studio *
                      </label>
                      <select
                        value={newPackageForm.branchId}
                        onChange={(e) =>
                          setNewPackageForm({
                            ...newPackageForm,
                            branchId: e.target.value as "all" | "cabang1" | "cabang2",
                          })
                        }
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white font-semibold focus:outline-none focus:border-blue-600"
                      >
                        <option value="all">Semua Cabang (Studio 1 &amp; 2)</option>
                        <option value="cabang1">Khusus Studio 1 (Syeh Quro)</option>
                        <option value="cabang2">Khusus Studio 2 (Telukjambe)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Durasi Estimasi *
                      </label>
                      <input
                        type="text"
                        required
                        value={newPackageForm.duration}
                        onChange={(e) => setNewPackageForm({ ...newPackageForm, duration: e.target.value })}
                        placeholder="Contoh: 45 Min"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Harga Paket (Rp) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={formatRibuan(newPackageForm.price)}
                        onChange={(e) => setNewPackageForm({ ...newPackageForm, price: parseRibuan(e.target.value) })}
                        placeholder="70.000"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-neutral-900"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                      Deskripsi Layanan
                    </label>
                    <textarea
                      rows={2}
                      value={newPackageForm.desc}
                      onChange={(e) => setNewPackageForm({ ...newPackageForm, desc: e.target.value })}
                      placeholder="Contoh: Konsultasi bentuk wajah, cuci rambut, potongan presisi, hot towel & styling."
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAddPackageOpen(false)}
                      className="px-4 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Simpan Paket
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">ID</th>
                        <th className="p-3.5">Nama Paket</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5">Deskripsi</th>
                        <th className="p-3.5">Durasi</th>
                        <th className="p-3.5">Harga</th>
                        <th className="p-3.5 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {(() => {
                        const filteredPackages = sortPackagesList(
                          packageList.filter((pkg) => {
                            const b = pkg.branchId || "all";
                            if (packageBranchFilter === "all") return true;
                            return b === "all" || b === packageBranchFilter;
                          })
                        );
                        if (filteredPackages.length === 0) {
                          return (
                            <tr>
                              <td colSpan={7} className="p-6 text-center text-neutral-500">
                                {packageList.length === 0
                                  ? "Belum ada paket layanan yang ditambahkan."
                                  : "Belum ada paket layanan pada filter cabang ini."}
                              </td>
                            </tr>
                          );
                        }
                        return filteredPackages.map((pkg) => (
                          <tr key={pkg.id} className="hover:bg-neutral-50/70">
                            <td className="p-3.5 font-mono text-neutral-500">{pkg.id}</td>
                            <td className="p-3.5 font-bold text-neutral-900">{pkg.name}</td>
                            <td className="p-3.5 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-xl text-[10px] font-semibold border ${
                                  (pkg.branchId || "all") === "all"
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-slate-100 text-slate-700 border-slate-200"
                                }`}
                              >
                                {(pkg.branchId || "all") === "all"
                                  ? "Semua Cabang"
                                  : pkg.branchId === "cabang1"
                                  ? "Studio 1 (Syeh Quro)"
                                  : "Studio 2 (Telukjambe)"}
                              </span>
                            </td>
                            <td className="p-3.5 text-neutral-500 max-w-xs truncate">{pkg.desc}</td>
                            <td className="p-3.5">{pkg.duration}</td>
                            <td className="p-3.5 font-bold text-neutral-900">Rp {pkg.price.toLocaleString("id-ID")}</td>
                            <td className="p-3.5 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditPackage(pkg)}
                                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-bold cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePackage(pkg.id)}
                                  className="px-2.5 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-xl text-[10px] font-bold cursor-pointer"
                                >
                                  Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        ));
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 5: STOK BARANG
          ========================================================================= */}
          {activeTab === "inventory" && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h3 className="font-serif text-base font-bold text-neutral-900">Manajemen Stok Barang &amp; Alat</h3>
                  <p className="text-xs text-neutral-500">Pantau ketersediaan produk pomade, powder, serta alat potong studio</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isAddStockOpen) {
                      setIsAddStockOpen(false);
                      setEditingStockId(null);
                    } else {
                      setEditingStockId(null);
                      setNewStockForm({
                        name: "",
                        category: "Produk Styling",
                        stock: 10,
                        minStock: 3,
                        unit: "Pcs",
                        price: 65000,
                        costPrice: 0,
                        branchId: user.branch === "cabang2" ? "cabang2" : "cabang1",
                      });
                      setIsAddStockOpen(true);
                    }
                  }}
                  className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-xl hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  {isAddStockOpen ? "Tutup Form" : "+ Tambah Barang / Produk"}
                </button>
              </div>

              {isAddStockOpen && (
                <form onSubmit={handleCreateStock} className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm space-y-4 text-xs">
                  <h4 className="font-serif text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-2">
                    {editingStockId
                      ? `Edit Barang & Tambah Stok (${editingStockId})`
                      : "Tambah Barang / Produk Baru (Otomatis Tampil di Kasir POS)"}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Nama Barang / Produk *
                      </label>
                      <input
                        type="text"
                        required
                        value={newStockForm.name}
                        onChange={(e) => setNewStockForm({ ...newStockForm, name: e.target.value })}
                        placeholder="Contoh: Monokrom Matte Clay 100g"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Kategori *
                      </label>
                      <select
                        value={newStockForm.category}
                        onChange={(e) => setNewStockForm({ ...newStockForm, category: e.target.value })}
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white focus:outline-none focus:border-neutral-900"
                      >
                        <option value="Produk Styling">Produk Styling</option>
                        <option value="Perawatan">Perawatan</option>
                        <option value="Alat & Consumable">Alat &amp; Consumable</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Harga Jual (Rp) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={formatRibuan(newStockForm.price)}
                        onChange={(e) => setNewStockForm({ ...newStockForm, price: parseRibuan(e.target.value) })}
                        placeholder="65.000"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-neutral-900"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                      Harga Modal / HPP (Rp)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatRibuan(newStockForm.costPrice)}
                      onChange={(e) => setNewStockForm({ ...newStockForm, costPrice: parseRibuan(e.target.value) })}
                      placeholder="35.000"
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-neutral-900"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Stok Awal *
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={newStockForm.stock}
                        onChange={(e) => setNewStockForm({ ...newStockForm, stock: Number(e.target.value) })}
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                        Satuan *
                      </label>
                      <input
                        type="text"
                        required
                        value={newStockForm.unit}
                        onChange={(e) => setNewStockForm({ ...newStockForm, unit: e.target.value })}
                        placeholder="Pcs / Botol / Box"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                      />
                    </div>
                    {user.role === "super_admin" && (
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                          Cabang *
                        </label>
                        <select
                          value={newStockForm.branchId}
                          onChange={(e) => setNewStockForm({ ...newStockForm, branchId: e.target.value as "cabang1" | "cabang2" })}
                          className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white focus:outline-none focus:border-neutral-900"
                        >
                          <option value="cabang1">Studio 1 — Syeh Quro</option>
                          <option value="cabang2">Studio 2 — Telukjambe</option>
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddStockOpen(false);
                        setEditingStockId(null);
                      }}
                      className="px-4 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      {editingStockId ? "Simpan Perubahan" : "Simpan Barang"}
                    </button>
                  </div>
                </form>
              )}

              {/* Stock Table */}
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">ID</th>
                        <th className="p-3.5">Nama Barang / Produk</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5">Kategori</th>
                        <th className="p-3.5">Sisa Stok</th>
                        <th className="p-3.5">Harga Jual</th>
                        <th className="p-3.5">Kondisi</th>
                        <th className="p-3.5">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {filteredStock.map((stk) => {
                        const isLow = stk.stock <= stk.minStock;
                        return (
                          <tr key={stk.id}>
                            <td className="p-3.5 font-mono text-neutral-500">{stk.id}</td>
                            <td className="p-3.5 font-bold text-neutral-900">{stk.name}</td>
                            <td className="p-3.5">{stk.branchId === "cabang1" ? "Syeh Quro" : "Telukjambe"}</td>
                            <td className="p-3.5 text-neutral-500">{stk.category}</td>
                            <td className="p-3.5 font-bold text-sm">
                              {stk.stock} <span className="text-xs font-normal text-neutral-500">{stk.unit}</span>
                            </td>
                            <td className="p-3.5">Rp {stk.price.toLocaleString("id-ID")}</td>
                            <td className="p-3.5">
                              {isLow ? (
                                <span className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-xl text-[10px] font-bold">
                                  Menipis (Min: {stk.minStock})
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 bg-zinc-100 text-zinc-800 border border-zinc-200 rounded-xl text-[10px] font-bold">
                                  Aman
                                </span>
                              )}
                            </td>
                            <td className="p-3.5">
                              <button
                                type="button"
                                onClick={() => openEditStock(stk)}
                                className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold rounded-xl border border-blue-200 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                + Stok / Edit
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 6: PENGAJUAN KASBON
          ========================================================================= */}
          {activeTab === "kasbon" && (
            <div className="space-y-6">
              {/* Form Ajukan Kasbon Baru (Langsung terbuka untuk Capster; toggle untuk Admin/Super Admin) */}
              {(user.role === "capster" || isKasbonFormOpen) && (() => {
                const targetName = user.role === "capster" ? user.name : kasbonForm.capsterName;
                const activeKasbonUsed = kasbonList
                  .filter(
                    (k) =>
                      k.capsterName.toLowerCase() === targetName.toLowerCase() &&
                      (k.status === "Menunggu" || k.status === "Disetujui")
                  )
                  .reduce((sum, k) => sum + k.nominal, 0);
                const maxKasbonLimit = studioSettings.maxKasbonAmount || 0;
                const remainingKasbon = maxKasbonLimit > 0 ? Math.max(0, maxKasbonLimit - activeKasbonUsed) : Infinity;
                const isLimitReached = maxKasbonLimit > 0 && remainingKasbon <= 0;

                return (
              <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-neutral-100 mb-4">
                  <div>
                    <h3 className="font-serif text-base font-bold text-neutral-900">Form Pengajuan Kasbon Capster</h3>
                    <p className="text-xs text-neutral-500">
                      Capster dapat mengajukan kasbon kebutuhan mendesak yang akan diproses persetujuannya oleh Super Admin
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs px-2.5 py-1 bg-neutral-100 rounded-xl text-neutral-700 font-bold">
                      Maks. Rp {maxKasbonLimit.toLocaleString("id-ID")}
                    </span>
                    {maxKasbonLimit > 0 && (
                      <span
                        className={`text-xs px-2.5 py-1 rounded-xl font-bold ${
                          isLimitReached
                            ? "bg-rose-100 text-rose-700 border border-rose-300"
                            : "bg-zinc-100 text-zinc-800 border border-zinc-200 border border-emerald-300"
                        }`}
                      >
                        Sisa Limit: Rp {remainingKasbon.toLocaleString("id-ID")}
                      </span>
                    )}
                  </div>
                </div>

                {isLimitReached && (
                  <div className="mb-4 p-3 bg-rose-50 border-2 border-rose-500 rounded-xl text-xs font-bold text-rose-800">
                    Batas maksimal kasbon (Rp {maxKasbonLimit.toLocaleString("id-ID")}) sudah tercapai. Anda tidak dapat mengajukan kasbon lagi sebelum kasbon aktif lunas/ditolak.
                  </div>
                )}

                <form onSubmit={handleApplyKasbon} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                      Nama Capster:
                    </label>
                    <input
                      type="text"
                      value={targetName}
                      onChange={(e) => setKasbonForm({ ...kasbonForm, capsterName: e.target.value })}
                      readOnly={user.role === "capster"}
                      required
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-neutral-50"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                      Nominal Kasbon (Rp):
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatRibuan(kasbonForm.nominal)}
                      onChange={(e) => setKasbonForm({ ...kasbonForm, nominal: String(parseRibuan(e.target.value) || "") })}
                      placeholder="Contoh: 300.000"
                      disabled={isLimitReached}
                      required
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-neutral-900 disabled:bg-neutral-100 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                      Alasan Kebutuhan:
                    </label>
                    <input
                      type="text"
                      value={kasbonForm.reason}
                      onChange={(e) => setKasbonForm({ ...kasbonForm, reason: e.target.value })}
                      placeholder="Contoh: Keperluan perbaikan motor"
                      disabled={isLimitReached}
                      required
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 disabled:bg-neutral-100 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div className="sm:col-span-3 text-right mt-2">
                    <button
                      type="submit"
                      disabled={isLimitReached}
                      className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isLimitReached ? "Limit Kasbon Tercapai" : "Kirim Pengajuan Kasbon"}
                    </button>
                  </div>
                </form>
              </div>
                );
              })()}

              {/* Kasbon History Table & Approval Actions */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-base font-bold text-neutral-900">Riwayat &amp; Status Kasbon</h3>
                    <p className="text-xs text-neutral-500">
                      {user.role === "super_admin"
                        ? "Sebagai Super Admin, Anda dapat menyetujui atau menolak pengajuan di bawah"
                        : "Status pengajuan kasbon Anda di cabang ini"}
                    </p>
                  </div>
                  {user.role !== "capster" && (
                    <button
                      type="button"
                      onClick={() => setIsKasbonFormOpen((prev) => !prev)}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors self-start sm:self-auto"
                    >
                      {isKasbonFormOpen ? "Tutup Form Kasbon" : "+ Ajukan Kasbon"}
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600 tracking-wider">
                      <tr>
                        <th className="p-3.5">ID Kasbon</th>
                        <th className="p-3.5">Nama Capster</th>
                        <th className="p-3.5">Cabang</th>
                        <th className="p-3.5">Nominal</th>
                        <th className="p-3.5">Alasan</th>
                        <th className="p-3.5">Tanggal</th>
                        <th className="p-3.5">Status</th>
                        {user.role === "super_admin" && <th className="p-3.5 text-right">Aksi Super Admin</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-neutral-700">
                      {filteredKasbon.map((k) => (
                        <tr key={k.id}>
                          <td className="p-3.5 font-mono font-bold text-neutral-900">{k.id}</td>
                          <td className="p-3.5 font-bold text-neutral-900">{k.capsterName}</td>
                          <td className="p-3.5">{k.branchId === "cabang1" ? "Syeh Quro" : "Telukjambe"}</td>
                          <td className="p-3.5 font-bold text-neutral-900">Rp {k.nominal.toLocaleString("id-ID")}</td>
                          <td className="p-3.5 text-neutral-600">{k.reason}</td>
                          <td className="p-3.5 text-neutral-400">{k.date}</td>
                          <td className="p-3.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-xl text-[10px] font-bold ${
                                k.status === "Disetujui"
                                  ? "bg-zinc-100 text-zinc-800 border border-zinc-200"
                                  : k.status === "Menunggu"
                                  ? "bg-zinc-200 text-zinc-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {k.status}
                            </span>
                          </td>
                          {user.role === "super_admin" && (
                            <td className="p-3.5 text-right">
                              {k.status === "Menunggu" ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateKasbonStatus(k.id, "Disetujui")}
                                    className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-bold cursor-pointer"
                                  >
                                    Setujui
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateKasbonStatus(k.id, "Ditolak")}
                                    className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-bold cursor-pointer"
                                  >
                                    Tolak 
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[10px] text-neutral-400">Selesai Diproses</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
          </div>
        </main>
      </div>

      {/* =========================================================================
          PREVIEW PHOTO SELFIE ABSENSI MODAL
      ========================================================================= */}
      {previewPhotoModal && (
        <div
          onClick={() => setPreviewPhotoModal(null)}
          className="fixed inset-0 bg-neutral-950/80 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-zinc-200 shadow-xl max-w-md w-full p-4 relative animate-in fade-in zoom-in-95"
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <span className="font-serif font-bold text-sm text-neutral-900">
                Bukti Foto Presensi Live Selfie
              </span>
              <button
                onClick={() => setPreviewPhotoModal(null)}
                className="text-neutral-400 hover:text-neutral-900 font-bold text-base cursor-pointer"
              >
                
              </button>
            </div>
            <div className="mt-3 aspect-video bg-black rounded-xl overflow-hidden relative">
              <img
                src={previewPhotoModal}
                alt="Foto Selfie Presensi"
                className="w-full h-full object-contain"
              />
            </div>
            <p className="text-[10px] text-neutral-400 text-center mt-2.5">
              Foto tervalidasi diambil langsung dari kamera studio saat clock-in pagi.
            </p>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: TAMBAH RESERVASI BOOKING MANUAL
      ========================================================================= */}
      {isAddBookingOpen && (
        <div
          onClick={() => setIsAddBookingOpen(false)}
          className="fixed inset-0 bg-neutral-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-zinc-200 shadow-xl max-w-lg w-full p-6 text-neutral-900 font-sans border border-zinc-200 relative animate-in fade-in zoom-in-95 duration-150 my-8"
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <div>
                <h3 className="font-serif text-base font-bold text-neutral-900">
                  Tambah Reservasi Booking Baru
                </h3>
                <p className="text-xs text-neutral-500">
                  Input reservasi customer manual (via WhatsApp / Telepon) agar antrean tidak bentrok.
                </p>
              </div>
              <button
                onClick={() => setIsAddBookingOpen(false)}
                className="text-neutral-400 hover:text-neutral-900 text-lg font-bold w-8 h-8 rounded-full flex items-center justify-center hover:bg-neutral-100 transition-colors cursor-pointer"
              >
                
              </button>
            </div>

            <form onSubmit={handleCreateBooking} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Nama Pelanggan *
                  </label>
                  <input
                    type="text"
                    required
                    value={newBookingForm.customerName}
                    onChange={(e) =>
                      setNewBookingForm({ ...newBookingForm, customerName: e.target.value })
                    }
                    placeholder="Contoh: Mas Satria"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Nomor WhatsApp / HP *
                  </label>
                  <input
                    type="tel"
                    required
                    value={newBookingForm.phone}
                    onChange={(e) =>
                      setNewBookingForm({ ...newBookingForm, phone: e.target.value })
                    }
                    placeholder="Contoh: 0812-3456-7890"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                  />
                </div>
              </div>

              {user.role === "super_admin" && (
                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Pilih Cabang Studio *
                  </label>
                  <select
                    value={newBookingForm.branchId}
                    onChange={(e) =>
                      setNewBookingForm({
                        ...newBookingForm,
                        branchId: e.target.value as "cabang1" | "cabang2",
                      })
                    }
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-white"
                  >
                    <option value="cabang1">Studio 1 — Syeh Quro</option>
                    <option value="cabang2">Studio 2 — Telukjambe</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Layanan Potong / Treatment *
                  </label>
                  <select
                    value={newBookingForm.serviceName}
                    onChange={(e) =>
                      setNewBookingForm({ ...newBookingForm, serviceName: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-white"
                  >
                    <option value="Signature Haircut & Style">Signature Haircut & Style (Rp 70k)</option>
                    <option value="The Monokrom Full Treatment">The Monokrom Full Treatment (Rp 110k)</option>
                    <option value="Beard Sculpting & Trim">Beard Sculpting & Trim (Rp 45k)</option>
                    <option value="Editorial Hair Coloring">Editorial Hair Coloring (Rp 180k)</option>
                    <option value="Hair Spa & Scalp Detox">Hair Spa & Scalp Detox (Rp 65k)</option>
                    <option value="Junior Haircut (Kids)">Junior Haircut (Kids) (Rp 50k)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Pilih Capster / Stylist *
                  </label>
                  <select
                    value={newBookingForm.capsterName}
                    onChange={(e) =>
                      setNewBookingForm({ ...newBookingForm, capsterName: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-white"
                  >
                    {registeredCapsters
                      .filter((c) =>
                        user.role === "capster"
                          ? c.branchId === user.branch
                          : c.branchId === newBookingForm.branchId
                      )
                      .map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.role})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Tanggal Booking *
                  </label>
                  <input
                    type="text"
                    value={newBookingForm.bookingDate}
                    onChange={(e) =>
                      setNewBookingForm({ ...newBookingForm, bookingDate: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Jam Sesi *
                  </label>
                  <select
                    value={newBookingForm.bookingTime}
                    onChange={(e) =>
                      setNewBookingForm({ ...newBookingForm, bookingTime: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900 bg-white"
                  >
                    {[
                      "10:00 WIB",
                      "10:30 WIB",
                      "11:00 WIB",
                      "11:30 WIB",
                      "12:00 WIB",
                      "12:30 WIB",
                      "13:00 WIB",
                      "13:30 WIB",
                      "14:00 WIB",
                      "14:30 WIB",
                      "15:00 WIB",
                      "15:30 WIB",
                      "16:00 WIB",
                      "16:30 WIB",
                      "17:00 WIB",
                      "17:30 WIB",
                      "18:00 WIB",
                      "18:30 WIB",
                      "19:00 WIB",
                      "19:30 WIB",
                      "20:00 WIB",
                    ].map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                  Catatan / Preferensi Gaya Rambut
                </label>
                <textarea
                  rows={2}
                  value={newBookingForm.notes}
                  onChange={(e) =>
                    setNewBookingForm({ ...newBookingForm, notes: e.target.value })
                  }
                  placeholder="Contoh: Mau model comma hair, bawa foto referensi"
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddBookingOpen(false)}
                  className="px-4 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs"
                >
                  Simpan Jadwal Booking
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {selectedReceipt && (
        <div
          onClick={() => setSelectedReceipt(null)}
          className="fixed inset-0 bg-neutral-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-zinc-200 shadow-xl max-w-sm w-full p-6 text-neutral-900 font-sans border border-zinc-200 relative animate-in fade-in zoom-in-95 duration-150 my-8"
          >
            {/* Close Button */}
            <button
              onClick={() => setSelectedReceipt(null)}
              className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-900 text-lg font-bold w-8 h-8 rounded-full flex items-center justify-center hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              
            </button>

            {/* Receipt Thermal Header */}
            <div className="text-center pb-4 border-b border-dashed border-neutral-300">
              <span className="font-serif text-lg font-bold tracking-[0.2em] uppercase block text-neutral-950">
                MONOKROM
              </span>
              <span className="text-[10px] tracking-[0.25em] uppercase text-neutral-500 block font-semibold">
                HAIR STUDIO KARAWANG
              </span>
              <p className="text-[11px] text-neutral-700 mt-2 font-bold">
                {selectedReceipt.branchName}
              </p>
              <p className="text-[10px] text-neutral-400">
                {selectedReceipt.branchId === "cabang1"
                  ? "Jl. Syeh Quro No. 12, Karawang Wetan"
                  : "Jl. HS. Ronggowaluyo, Telukjambe Timur"}
              </p>
              <p className="text-[10px] text-neutral-400">Telp / WA: 0812-8888-9999</p>
            </div>

            {/* Receipt Metadata */}
            <div className="py-3 border-b border-dashed border-neutral-300 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-neutral-500">No. Invoice:</span>
                <span className="font-mono font-bold text-neutral-900">{selectedReceipt.invoiceNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Waktu:</span>
                <span className="text-neutral-700">{selectedReceipt.timestamp}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Pelanggan:</span>
                <span className="font-semibold text-neutral-900">{selectedReceipt.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Capster:</span>
                <span className="font-semibold text-neutral-900">{selectedReceipt.capsterName}</span>
              </div>
            </div>

            {/* Items Breakdown */}
            <div className="py-3 border-b border-dashed border-neutral-300 text-xs space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block mb-1">
                RINCIAN LAYANAN &amp; PRODUK:
              </span>
              {selectedReceipt.items.map((it, idx) => (
                <div key={idx} className="flex justify-between items-start">
                  <div className="pr-2">
                    <span className="text-neutral-800 font-medium block">{it.name}</span>
                    <span className="text-[10px] text-neutral-400">x{it.quantity}</span>
                  </div>
                  <span className="font-bold text-neutral-900 whitespace-nowrap">
                    Rp {(it.price * it.quantity).toLocaleString("id-ID")}
                  </span>
                </div>
              ))}
            </div>

            {/* Total & Payment */}
            <div className="py-3 border-b border-dashed border-neutral-300 text-xs space-y-1.5">
              <div className="flex justify-between text-neutral-500">
                <span>Subtotal:</span>
                <span>
                  Rp {(
                    selectedReceipt.totalAmount + (selectedReceipt.discountAmount || 0)
                  ).toLocaleString("id-ID")}
                </span>
              </div>
              {selectedReceipt.discountAmount && selectedReceipt.discountAmount > 0 ? (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Diskon Promo ({selectedReceipt.promoCode || "VOUCHER"}):</span>
                  <span>-Rp {selectedReceipt.discountAmount.toLocaleString("id-ID")}</span>
                </div>
              ) : (
                <div className="flex justify-between text-neutral-500">
                  <span>Diskon / Potongan:</span>
                  <span>Rp 0</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-neutral-950 pt-1.5 border-t border-neutral-100">
                <span>TOTAL BAYAR:</span>
                <span className="font-serif text-base">
                  Rp {selectedReceipt.totalAmount.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between text-[11px] pt-1">
                <span className="text-neutral-500">Metode Pembayaran:</span>
                <span className="font-bold text-emerald-700 bg-zinc-100 px-2 py-0.5 rounded-xl border border-zinc-200">
                  {selectedReceipt.paymentMethod} (Lunas)
                </span>
              </div>
            </div>

            {/* Footer Tagline */}
            <div className="text-center pt-4 text-neutral-500 text-[10px] space-y-1">
              <p className="font-semibold text-neutral-700">Terima kasih atas kunjungan Anda!</p>
              <p>Potongan Rapi, Tampil Percaya Diri Bersama Monokrom.</p>
              <p className="text-[9px] text-neutral-400">Simpan struk ini sebagai bukti transaksi resmi.</p>
            </div>

            {/* Action Buttons */}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl border border-blue-600 text-xs font-bold shadow-xs active:scale-[0.99] transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <span>Cetak Struk</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="w-full py-2.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl border border-zinc-200 text-xs font-bold shadow-xs active:scale-[0.99] transition-all cursor-pointer border border-zinc-200"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    
      {/* =========================================================================
          MODAL: SLIP GAJI FORMAL CAPSTER (PRINTABLE)
      ========================================================================= */}
      {/* MODAL: EDIT JAM ABSENSI (KHUSUS SUPER ADMIN) */}
      {editingAttendance && user.role === "super_admin" && (
        <div
          onClick={() => !isSavingAttendanceEdit && setEditingAttendance(null)}
          className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveAttendanceEdit}
            className="bg-white rounded-2xl w-full max-w-md border border-zinc-200 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-slate-900">
                  Edit Jam Absensi Capster
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingAttendance.capsterName} • {editingAttendance.date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAttendance(null)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-[11px] text-blue-900">
              Status kehadiran dan keterlambatan otomatis dihitung ulang berdasarkan batas jam masuk ({studioSettings.attendanceStartTime} WIB) dan langsung memperbarui potongan di Rekap Payroll.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                  Jam Masuk (JJ:MM) *
                </label>
                <input
                  type="text"
                  required
                  value={editingAttendance.clockIn}
                  onChange={(e) =>
                    setEditingAttendance({ ...editingAttendance, clockIn: e.target.value })
                  }
                  placeholder="Contoh: 09:55"
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl font-mono font-bold text-neutral-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                  Jam Pulang (JJ:MM / Belum)
                </label>
                <input
                  type="text"
                  value={editingAttendance.clockOut}
                  onChange={(e) =>
                    setEditingAttendance({ ...editingAttendance, clockOut: e.target.value })
                  }
                  placeholder="21:00 atau Belum"
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl font-mono font-bold text-neutral-900 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSavingAttendanceEdit}
                onClick={() => setEditingAttendance(null)}
                className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingAttendanceEdit}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isSavingAttendanceEdit ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedPayrollSlip && (
        <div
          onClick={() => setSelectedPayrollSlip(null)}
          className="fixed inset-0 bg-neutral-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            id="payroll-slip-printable"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-zinc-200 shadow-xl max-w-lg w-full p-6 text-neutral-900 font-sans relative animate-in fade-in zoom-in-95 my-8"
          >
            {/* Close Button */}
            <button
              onClick={() => setSelectedPayrollSlip(null)}
              className="no-print absolute top-4 right-4 text-neutral-400 hover:text-neutral-900 text-lg font-bold w-8 h-8 rounded-full flex items-center justify-center hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              ×
            </button>

            {/* Slip Header */}
            <div className="text-center pb-4 border-b border-dashed border-neutral-300">
              <span className="font-serif text-lg font-bold tracking-[0.2em] uppercase block text-neutral-950">
                MONOKROM
              </span>
              <span className="text-[10px] tracking-[0.25em] uppercase text-neutral-500 block font-semibold">
                HAIR STUDIO KARAWANG
              </span>
              <h3 className="text-sm font-bold text-neutral-900 mt-2">
                SLIP PEMBAYARAN GAJI &amp; KOMISI CAPSTER
              </h3>
              <p className="text-[11px] text-neutral-500">
                Periode Bulan:{" "}
                {selectedPayrollSlip.periodLabel ||
                  new Date().toLocaleDateString("id-ID", {
                    timeZone: "Asia/Jakarta",
                    month: "long",
                    year: "numeric",
                  })}{" "}
                • Dokumen Resmi Studio {selectedPayrollSlip.isPaid ? "• LUNAS DIBAYAR" : ""}
              </p>
            </div>

            {/* Capster Identity */}
            <div className="py-3 border-b border-neutral-200 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-neutral-500">Nama Capster:</span>
                <span className="font-bold text-neutral-900">{selectedPayrollSlip.capsterName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Nomor Registrasi / ID:</span>
                <span className="font-mono font-bold text-neutral-900">{selectedPayrollSlip.capsterId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Jabatan:</span>
                <span className="text-neutral-800">{selectedPayrollSlip.position}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Penempatan Cabang:</span>
                <span className="text-neutral-800">{selectedPayrollSlip.branchName}</span>
              </div>
            </div>

            {/* Income Breakdown */}
            <div className="py-3 border-b border-neutral-200 text-xs space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block mb-1">
                PENGHASILAN BULAN BERJALAN:
              </span>
              <div className="flex justify-between">
                <span className="text-neutral-700">Gaji Pokok Bulanan (Hadir {selectedPayrollSlip.attendanceDays} hari):</span>
                <span className="font-semibold text-neutral-900">
                  Rp {selectedPayrollSlip.basePayTotal.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-700">Komisi Lembur Jasa (Transaksi Luar Jam Kerja):</span>
                <span className="font-semibold text-amber-700">
                  +Rp {selectedPayrollSlip.serviceCommission.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-700">Komisi Jasa &amp; Treatment:</span>
                <span className="font-semibold text-emerald-700">
                  +Rp {(selectedPayrollSlip.treatmentCommission || 0).toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-700">Insentif Penjualan Produk:</span>
                <span className="font-semibold text-emerald-700">
                  +Rp {(selectedPayrollSlip.productCommission || 0).toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            {/* Deduction Breakdown */}
            <div className="py-3 border-b border-dashed border-neutral-300 text-xs space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block mb-1">
                POTONGAN &amp; PENYESUAIAN:
              </span>
              <div className="flex justify-between text-rose-600 font-medium">
                <span>Potongan Kasbon Terbayar (Disetujui Admin):</span>
                <span>
                  {selectedPayrollSlip.kasbonDeduction > 0
                    ? `-Rp ${selectedPayrollSlip.kasbonDeduction.toLocaleString("id-ID")}`
                    : "Rp 0"}
                </span>
              </div>
              {(selectedPayrollSlip.absenceDeduction || 0) > 0 && (
                <div className="flex justify-between text-rose-600 font-medium">
                  <span>Potongan Kelebihan Libur ({selectedPayrollSlip.excessLeaveDays || 0} hari):</span>
                  <span>-Rp {(selectedPayrollSlip.absenceDeduction || 0).toLocaleString("id-ID")}</span>
                </div>
              )}
              {(selectedPayrollSlip.lateDeduction || 0) > 0 && (
                <div className="flex justify-between text-rose-600 font-medium">
                  <span>
                    Potongan Keterlambatan ({selectedPayrollSlip.lateDaysCount || 0} hari • {selectedPayrollSlip.lateTotalBlocks || 0} blok):
                  </span>
                  <span>-Rp {(selectedPayrollSlip.lateDeduction || 0).toLocaleString("id-ID")}</span>
                </div>
              )}
            </div>

            {/* Take Home Pay */}
            <div className="py-4 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">TAKE HOME PAY (GAJI BERSIH)</span>
              <span className="text-xl font-bold font-mono text-blue-600">
                Rp{" "}
                {(
                  selectedPayrollSlip.takeHomePay ??
                  Math.max(
                    0,
                    (selectedPayrollSlip.basePayNet ??
                      Math.max(
                        0,
                        selectedPayrollSlip.basePayTotal -
                          (selectedPayrollSlip.absenceDeduction || 0) -
                          (selectedPayrollSlip.lateDeduction || 0)
                      )) +
                      selectedPayrollSlip.totalCommission -
                      (selectedPayrollSlip.kasbonDeduction || 0)
                  )
                ).toLocaleString("id-ID")}
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
              >
                Cetak Slip Gaji
              </button>
              <button
                type="button"
                onClick={() => setSelectedPayrollSlip(null)}
                className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: TERBITKAN KODE PROMO / VOUCHER BARU
      ========================================================================= */}
      {isAddPromoModalOpen && (
        <div
          onClick={() => setIsAddPromoModalOpen(false)}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 text-slate-900 font-sans"
          >
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Terbitkan Kode Promo / Voucher Baru
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Buat kode diskon baru yang langsung dapat digunakan pada Point of Sale (POS).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddPromoModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreatePromo} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                  Kode Promo (Huruf Kapital) *
                </label>
                <input
                  type="text"
                  required
                  value={newPromoForm.code}
                  onChange={(e) => setNewPromoForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                  placeholder="Contoh: MONOKROM20"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold uppercase focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                  Judul / Keterangan Promo *
                </label>
                <input
                  type="text"
                  required
                  value={newPromoForm.title}
                  onChange={(e) => setNewPromoForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Contoh: Diskon Akhir Bulan 20%"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Jenis Diskon *
                  </label>
                  <select
                    value={newPromoForm.type}
                    onChange={(e) =>
                      setNewPromoForm((prev) => ({
                        ...prev,
                        type: e.target.value === "fixed" ? "fixed" : "percentage",
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                  >
                    <option value="percentage">Persentase (%)</option>
                    <option value="fixed">Nominal Tetap (Rp)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    {newPromoForm.type === "percentage" ? "Nilai Diskon (%)" : "Nilai Potongan (Rp)"}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={newPromoForm.type === "percentage" ? newPromoForm.discountValue : formatRibuan(newPromoForm.discountValue)}
                    onChange={(e) =>
                      setNewPromoForm((prev) => ({
                        ...prev,
                        discountValue:
                          prev.type === "percentage"
                            ? Math.min(100, Math.max(1, Number(e.target.value) || 0))
                            : parseRibuan(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Min. Belanja (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatRibuan(newPromoForm.minOrder)}
                    onChange={(e) => setNewPromoForm((prev) => ({ ...prev, minOrder: parseRibuan(e.target.value) }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Maksimal Potongan (Rp) — Kosong / 0 = Tanpa Batas
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatRibuan(newPromoForm.maxDiscount)}
                    onChange={(e) => setNewPromoForm((prev) => ({ ...prev, maxDiscount: parseRibuan(e.target.value) }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Cakupan Cabang Studio *
                  </label>
                  <select
                    value={newPromoForm.branchId}
                    onChange={(e) =>
                      setNewPromoForm((prev) => ({
                        ...prev,
                        branchId: e.target.value as "all" | "cabang1" | "cabang2",
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                  >
                    <option value="all">Semua Cabang (Studio 1 &amp; 2)</option>
                    <option value="cabang1">Khusus Studio 1 (Syeh Quro)</option>
                    <option value="cabang2">Khusus Studio 2 (Telukjambe)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Batas Waktu Berlaku
                  </label>
                  <input
                    type="text"
                    value={newPromoForm.validUntil}
                    onChange={(e) => setNewPromoForm((prev) => ({ ...prev, validUntil: e.target.value }))}
                    placeholder="31 Des 2026"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddPromoModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  Terbitkan Voucher Promo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: CETAK REKAP BULANAN PAYROLL
      ========================================================================= */}
      {isPayrollRecapOpen && (
        <div
          onClick={() => setIsPayrollRecapOpen(false)}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-4xl w-full p-6 text-slate-900 font-sans max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between pb-4 border-b border-slate-200">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-blue-600 block">
                  MONOKROM HAIR STUDIO KARAWANG • DOKUMEN RESMI
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  Rekapitulasi Payroll Bulanan — {payrollPeriodLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPayrollRecapOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-semibold text-slate-600">
                  <tr>
                    <th className="p-2.5">Capster</th>
                    <th className="p-2.5">Cabang</th>
                    <th className="p-2.5 text-center">Hadir</th>
                    <th className="p-2.5 text-right">Gaji Pokok</th>
                    <th className="p-2.5 text-right">Lembur</th>
                    <th className="p-2.5 text-right">Treatment</th>
                    <th className="p-2.5 text-right">Produk</th>
                    <th className="p-2.5 text-right">Kasbon</th>
                    <th className="p-2.5 text-right">Pot. Libur</th>
                    <th className="p-2.5 text-right">Pot. Telat</th>
                    <th className="p-2.5 text-right">Take Home Pay</th>
                    <th className="p-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payrollComputedRows.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="p-6 text-center text-slate-400">
                        Belum ada data capster terdaftar untuk direkap.
                      </td>
                    </tr>
                  ) : (
                    payrollComputedRows.map((row) => (
                      <tr key={row.capster.id}>
                        <td className="p-2.5 font-semibold text-slate-900">{row.capster.name}</td>
                        <td className="p-2.5 text-slate-600">{row.capster.branchId === "cabang1" ? "Studio 1" : "Studio 2"}</td>
                        <td className="p-2.5 text-center">{row.daysPresent}h</td>
                        <td className="p-2.5 text-right font-mono">Rp {row.totalBasePay.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-right font-mono">Rp {row.serviceComm.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-right font-mono">Rp {row.treatmentComm.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-right font-mono">Rp {row.prodComm.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-right font-mono text-rose-600">-Rp {row.approvedKasbon.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-right font-mono text-rose-600">-Rp {row.absenceDeduction.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-right font-mono text-rose-600">-Rp {row.lateDeduction.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">Rp {row.takeHomePay.toLocaleString("id-ID")}</td>
                        <td className="p-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${row.paidRecord ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                            {row.paidRecord ? "Sudah Bayar" : "Belum"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between text-xs">
              <div>
                <span className="text-slate-500 block">Disetujui Oleh,</span>
                <strong className="text-slate-900 block mt-6">Owner</strong>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsPayrollRecapOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  Cetak Dokumen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: DETAIL RESERVASI BOOKING
      ========================================================================= */}
      {selectedBookingDetail && (
        <div
          onClick={() => setSelectedBookingDetail(null)}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 text-slate-900 font-sans space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Detail Reservasi Booking</h3>
              <button
                type="button"
                onClick={() => setSelectedBookingDetail(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Cabang Studio:</span>
                <span className="font-semibold text-slate-900">{selectedBookingDetail.branchName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nama Pelanggan:</span>
                <span className="font-semibold text-slate-900">{selectedBookingDetail.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">No. WhatsApp:</span>
                <span className="font-mono font-semibold text-slate-900">{selectedBookingDetail.phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Layanan:</span>
                <span className="font-semibold text-slate-900">{selectedBookingDetail.serviceName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tanggal &amp; Jam:</span>
                <span className="font-semibold text-slate-900">
                  {selectedBookingDetail.bookingDate} • {selectedBookingDetail.bookingTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status:</span>
                <span className="font-bold text-blue-700">{selectedBookingDetail.status}</span>
              </div>
              {selectedBookingDetail.notes && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <span className="text-slate-500 block mb-1">Catatan Pelanggan:</span>
                  <p className="text-slate-800">{selectedBookingDetail.notes}</p>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap justify-end gap-2">
              {user.role !== "capster" && selectedBookingDetail.status === "Menunggu" && (
                <button
                  type="button"
                  onClick={() => {
                    updateBookingStatus(selectedBookingDetail.id, "Terkonfirmasi");
                    setSelectedBookingDetail(null);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Konfirmasi (ACC)
                </button>
              )}
              {user.role !== "capster" && selectedBookingDetail.status !== "Dibatalkan" && selectedBookingDetail.status !== "Selesai" && (
                <button
                  type="button"
                  onClick={() => {
                    updateBookingStatus(selectedBookingDetail.id, "Dibatalkan");
                    setSelectedBookingDetail(null);
                  }}
                  className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Batalkan
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedBookingDetail(null)}
                className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TOAST STATUS NOTIFICATION
      ========================================================================= */}
      {toastMessage && (
        <div
          className={`fixed top-5 right-5 z-[60] px-4 py-3 rounded-xl shadow-xl border text-xs font-bold flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-200 ${
            toastMessage.type === "success"
              ? "bg-slate-900 text-white border-slate-800"
              : "bg-rose-600 text-white border-rose-500"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              toastMessage.type === "success" ? "bg-emerald-400" : "bg-white"
            }`}
          />
          <span>{toastMessage.text}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-2 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* =========================================================================
          MODAL: CATAT PENGELUARAN OPERASIONAL
      ========================================================================= */}
      {isAddExpenseModalOpen && (
        <div
          onClick={() => setIsAddExpenseModalOpen(false)}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 text-slate-900 font-sans"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Catat Pengeluaran Operasional
                </h3>
                <p className="text-[11px] text-slate-500">
                  Otomatis mengurangi estimasi Laba Bersih Studio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddExpenseModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleAddExpense} className="mt-4 space-y-3 text-xs">
              {user.role === "super_admin" && selectedBranch === "all" && (
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Cabang Studio *
                  </label>
                  <select
                    value={expenseForm.branchId}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({
                        ...prev,
                        branchId: e.target.value === "cabang2" ? "cabang2" : "cabang1",
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                  >
                    <option value="cabang1">Studio 1 — Syeh Quro</option>
                    <option value="cabang2">Studio 2 — Telukjambe</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseForm.expenseDate}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({ ...prev, expenseDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                    Kategori *
                  </label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({ ...prev, category: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                  >
                    <option value="Perlengkapan Studio">Perlengkapan Studio</option>
                    <option value="Listrik & Air">Listrik &amp; Air</option>
                    <option value="Kebersihan">Kebersihan</option>
                    <option value="Sewa & Perawatan">Sewa &amp; Perawatan</option>
                    <option value="Operasional Lainnya">Operasional Lainnya</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                  Nominal Pengeluaran (Rp) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={formatRibuan(expenseForm.amount)}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({ ...prev, amount: parseRibuan(e.target.value) }))
                  }
                  placeholder="Contoh: 50.000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                  Keterangan *
                </label>
                <input
                  type="text"
                  required
                  value={expenseForm.description}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Contoh: Beli 2 air galon + tisu"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddExpenseModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingExpense}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isSavingExpense ? "Menyimpan..." : "Simpan Pengeluaran"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL KONFIRMASI HAPUS (CUSTOM POPUP RAPI)
      ========================================================================= */}
      {confirmModal && (
        <div
          onClick={() => setConfirmModal(null)}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-sm w-full p-6 text-slate-900 font-sans"
          >
            <h3 className="text-base font-bold text-slate-900">
              {confirmModal.title}
            </h3>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              {confirmModal.message}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}