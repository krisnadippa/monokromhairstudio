"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import gsap from "gsap";
import SmoothBrandTitle from "@/components/SmoothBrandTitle";
import { isColoringPackage, sortPackagesList } from "@/lib/packages";

const TOP_GALLERY = [
  { id: 1, src: "/images/gmb1.png", alt: "Monokrom Hair Studio Editorial 1", mobile: true },
  { id: 2, src: "/images/gmb2.png", alt: "Monokrom Hair Studio Editorial 2", mobile: true },
  { id: 3, src: "/images/gmb3.png", alt: "Monokrom Hair Studio Editorial 3", mobile: false },
  { id: 4, src: "/images/gmb4.png", alt: "Monokrom Hair Studio Editorial 4", mobile: false },
];

interface ServiceItem {
  id: string;
  name: string;
  desc: string;
  duration: string;
  price: string;
  branchId?: "all" | "cabang1" | "cabang2";
}

interface PromoCode {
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

const DEFAULT_PROMOS: PromoCode[] = [];

const SERVICES: ServiceItem[] = [
  {
    id: "signature-cut",
    name: "Signature Haircut & Style",
    desc: "Konsultasi bentuk wajah, cuci rambut, potongan presisi, hot towel & premium styling.",
    duration: "45 Min",
    price: "Rp 70.000",
  },
  {
    id: "beard-sculpting",
    name: "Beard Sculpting & Trim",
    desc: "Perapian dan pembentukan kumis/jenggot detail, contouring razor & aftershave.",
    duration: "30 Min",
    price: "Rp 45.000",
  },
  {
    id: "monokrom-full",
    name: "The Monokrom Full Treatment",
    desc: "Signature Haircut + Beard trim + Relaksasi pijat kepala + Cuci muka & styling.",
    duration: "75 Min",
    price: "Rp 110.000",
  },
  {
    id: "hair-color",
    name: "Editorial Hair Coloring",
    desc: "Pewarnaan rambut trendi (Ash grey, platinum blonde, natural black, fashion color).",
    duration: "90 Min",
    price: "Mulai Rp 180.000",
  },
  {
    id: "scalp-spa",
    name: "Hair Spa & Scalp Detox",
    desc: "Pembersihan pori-pori kulit kepala mendalam, anti-ketombe & hair tonic massage.",
    duration: "45 Min",
    price: "Rp 65.000",
  },
  {
    id: "junior-cut",
    name: "Junior Haircut (Kids)",
    desc: "Potongan rambut rapi, stylish, dan ramah anak.",
    duration: "30 Min",
    price: "Rp 50.000",
  },
];

const TIME_SLOTS = [
  "10:00",
  "11:00",
  "12:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00",
  "18:00",
  "19:00",
  "20:00",
];

interface ReviewItem {
  id: number;
  name: string;
  isLocalGuide?: boolean;
  meta: string;
  time: string;
  rating: number;
  text: string;
  service?: string;
  tags: string[];
  avatarBg: string;
  avatarChar: string;
}

const REVIEW_FILTERS = [
  { id: "all", label: "Semua", count: 15 },
  { id: "strategis", label: "Strategis", count: 3 },
  { id: "harga", label: "Harga", count: 3 },
  { id: "promo", label: "Promo", count: 2 },
  { id: "luas", label: "Luas", count: 2 },
];

const REVIEWS: ReviewItem[] = [
  {
    id: 1,
    name: "Dito Adi Pratama",
    isLocalGuide: false,
    meta: "2 ulasan · 3 foto",
    time: "2 tahun lalu",
    rating: 5,
    text: "Tempat potong rambut terbaru. Lokasi strategis dekat dengan jalan raya mudah di temukan. Pelayanan memuaskan.",
    tags: ["strategis", "promo"],
    avatarBg: "bg-blue-600",
    avatarChar: "D",
  },
  {
    id: 2,
    name: "Sani Abdillah",
    isLocalGuide: true,
    meta: "Local Guide · 8 ulasan · 8 foto",
    time: "2 tahun lalu",
    rating: 5,
    text: "pelayanannya oke banget, dateng paling terakhir tetep pelayanan ga dibedain...",
    tags: ["harga"],
    avatarBg: "bg-emerald-600",
    avatarChar: "S",
  },
  {
    id: 3,
    name: "Regy edry Miraza",
    isLocalGuide: false,
    meta: "2 ulasan · 6 foto",
    time: "2 tahun lalu",
    rating: 5,
    text: "Pelayanan bagus n potongan sesuai sama yg di minta,, dapet harga promo di 35K untuk harga normalnya 50K. Trimkasi monokrom hair studio. Bakal langganan d sini nii…",
    tags: ["harga", "promo"],
    avatarBg: "bg-purple-600",
    avatarChar: "R",
  },
  {
    id: 4,
    name: "tri syahputra",
    isLocalGuide: false,
    meta: "1 ulasan",
    time: "2 tahun lalu",
    rating: 5,
    text: "Tempat potong rambut terbaru. Lokasi strategis dekat dengan jalan raya mudah di temukan. Pelayanan memuaskan",
    tags: ["strategis"],
    avatarBg: "bg-orange-600",
    avatarChar: "T",
  },
  {
    id: 5,
    name: "Chintjin Muljanih",
    isLocalGuide: true,
    meta: "Local Guide · 27 ulasan · 13 foto",
    time: "2 tahun lalu",
    rating: 5,
    text: "Pelayanan cepat,tempat bagus nyaman. Overall bagus",
    tags: ["strategis"],
    avatarBg: "bg-rose-600",
    avatarChar: "C",
  },
  {
    id: 6,
    name: "Gonadi",
    isLocalGuide: true,
    meta: "Local Guide · 26 ulasan · 4 foto",
    time: "2 tahun lalu",
    rating: 5,
    text: "Pelayanan baik, ruang tunggu juga bersih dan ac",
    service: "Penataan rambut",
    tags: ["luas"],
    avatarBg: "bg-indigo-600",
    avatarChar: "G",
  },
  {
    id: 7,
    name: "jaenudin",
    isLocalGuide: false,
    meta: "1 ulasan",
    time: "2 tahun lalu",
    rating: 5,
    text: "Tempat nyaman luas, pelayanan gooddd",
    tags: ["luas"],
    avatarBg: "bg-teal-600",
    avatarChar: "J",
  },
  {
    id: 8,
    name: "Adithya Pratama",
    isLocalGuide: false,
    meta: "6 ulasan",
    time: "2 tahun lalu",
    rating: 5,
    text: "Pelayanan baik",
    tags: [],
    avatarBg: "bg-amber-600",
    avatarChar: "A",
  },
  {
    id: 9,
    name: "Wahid Rahman",
    isLocalGuide: false,
    meta: "1 ulasan",
    time: "2 tahun lalu",
    rating: 5,
    text: "Pelayanan baik",
    tags: [],
    avatarBg: "bg-cyan-600",
    avatarChar: "W",
  },
  {
    id: 10,
    name: "絆Riinn",
    isLocalGuide: false,
    meta: "3 ulasan · 1 foto",
    time: "2 tahun lalu",
    rating: 5,
    text: "Pelayanan yang bagus",
    service: "Penataan rambut",
    tags: [],
    avatarBg: "bg-fuchsia-600",
    avatarChar: "絆",
  },
  {
    id: 11,
    name: "Danial Novaldi",
    isLocalGuide: false,
    meta: "1 ulasan",
    time: "setahun lalu",
    rating: 5,
    text: "Bagus sekali, pelayanan ramah,",
    service: "Potongan anak",
    tags: [],
    avatarBg: "bg-sky-600",
    avatarChar: "D",
  },
  {
    id: 12,
    name: "Hermansyah",
    isLocalGuide: false,
    meta: "4 ulasan",
    time: "setahun lalu",
    rating: 5,
    text: "Pelayanan oke dan cuttingan rapi...",
    tags: [],
    avatarBg: "bg-red-600",
    avatarChar: "H",
  },
  {
    id: 13,
    name: "amin yoga",
    isLocalGuide: false,
    meta: "1 ulasan",
    time: "setahun lalu",
    rating: 5,
    text: "pelayanan dan hasil cukur mantap...",
    tags: ["harga"],
    avatarBg: "bg-green-600",
    avatarChar: "A",
  },
  {
    id: 14,
    name: "Ashabil Kahfi",
    isLocalGuide: false,
    meta: "2 ulasan · 2 foto",
    time: "setahun lalu",
    rating: 5,
    text: "Nyaman dengan pelayanan nya",
    tags: [],
    avatarBg: "bg-violet-600",
    avatarChar: "A",
  },
  {
    id: 15,
    name: "Riscy Dwi Ramadhan",
    isLocalGuide: false,
    meta: "4 ulasan · 6 foto",
    time: "setahun lalu",
    rating: 5,
    text: "Pelayanan baik",
    tags: [],
    avatarBg: "bg-stone-600",
    avatarChar: "R",
  },
];

export default function LandingPage() {
  const pageRef = useRef<HTMLDivElement | null>(null);

  // Form State
  const [selectedBranch, setSelectedBranch] = useState<"cabang1" | "cabang2">("cabang1");
  const [selectedService, setSelectedService] = useState<string>("signature-cut");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedTime, setSelectedTime] = useState<string>("13:00");
  const [clientName, setClientName] = useState<string>("");
  const [clientPhone, setClientPhone] = useState<string>("");
  const [clientNotes, setClientNotes] = useState<string>("");
  const [isUpdated, setIsUpdated] = useState<boolean>(false);
  const [closedDates, setClosedDates] = useState<string[]>([]);

  // Reviews State
  const [reviewFilter, setReviewFilter] = useState<string>("all");

  // Promo Vouchers State (Synced from Super Admin)
  const [activePromos, setActivePromos] = useState<PromoCode[]>(DEFAULT_PROMOS.filter((p) => p.isActive));
  const [copiedPromoCode, setCopiedPromoCode] = useState<string | null>(null);
  const [addonList, setAddonList] = useState<ServiceItem[]>([
    { id: "ADD-01", name: "Add On Bleaching", desc: "Tambahan biaya bleaching (kelipatan per tingkat/takaran).", duration: "Add-On", price: "Rp 50.000" },
    { id: "ADD-02", name: "Add On Coloring", desc: "Tambahan biaya pewarnaan (kelipatan per takaran/panjang).", duration: "Add-On", price: "Rp 50.000" },
    { id: "ADD-03", name: "Add On Braid Box", desc: "Tambahan biaya kepang braid box (sesuai tingkat kerumitan).", duration: "Add-On", price: "Rp 50.000" },
    { id: "ADD-04", name: "Add On Cornrow", desc: "Tambahan biaya kepang cornrow (sesuai pola/panjang).", duration: "Add-On", price: "Rp 50.000" },
  ]);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [landingCatalogTab, setLandingCatalogTab] = useState<"all" | "service" | "coloring">("all");

  interface RegisteredCapster {
    id: string;
    name: string;
    branchId: "cabang1" | "cabang2";
    branchName: string;
    role: string;
    photoUrl?: string | null;
  }

  interface CapsterReviewItem {
    id: string;
    capsterId: string;
    capsterName: string;
    branchId: "cabang1" | "cabang2";
    customerName: string;
    rating: number;
    date: string;
    serviceName: string;
    comment: string;
    tags: string[];
  }

  const [registeredCapsters, setRegisteredCapsters] = useState<RegisteredCapster[]>([]);
  const [capsterReviews, setCapsterReviews] = useState<CapsterReviewItem[]>([]);
  const [branchWaNumbers, setBranchWaNumbers] = useState<{ cabang1: string; cabang2: string }>({
    cabang1: "",
    cabang2: "",
  });
  const [storedBookings, setStoredBookings] = useState<Array<{
    id: string;
    branchId: string;
    bookingDate: string;
    bookingTime: string;
    status: string;
  }>>([]);
  const [todayStr, setTodayStr] = useState<string>("");
  const [nowMinutesWib, setNowMinutesWib] = useState<number>(-1);
  const [calendarYear, setCalendarYear] = useState<number>(2026);
  const [calendarMonth, setCalendarMonth] = useState<number>(11); // 0-indexed
  const [isCalendarOpen, setIsCalendarOpen] = useState<boolean>(false);

  useEffect(() => {
    if (isCalendarOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isCalendarOpen]);
  const [reviewForm, setReviewForm] = useState({
    branchId: "cabang1" as "cabang1" | "cabang2",
    capsterId: "",
    customerName: "",
    serviceName: "Haircut",
    rating: 5,
    comment: "",
  });
  const [reviewSubmittedMsg, setReviewSubmittedMsg] = useState("");
  const [servicesList, setServicesList] = useState<ServiceItem[]>([
  {
    "id": "PKG-01",
    "name": "Haircut",
    "desc": "Potongan rambut presisi dengan konsultasi gaya.",
    "duration": "45 Min",
    "price": "Rp 65.000"
  },
  {
    "id": "PKG-02",
    "name": "Premium Haircut",
    "desc": "Haircut + cuci rambut + pijat relaksasi + styling premium.",
    "duration": "60 Min",
    "price": "Rp 110.000"
  },
  {
    "id": "PKG-03",
    "name": "Junior Haircut",
    "desc": "Potongan rambut rapi khusus anak-anak.",
    "duration": "30 Min",
    "price": "Rp 75.000"
  },
  {
    "id": "PKG-04",
    "name": "Beard Trim",
    "desc": "Perapian kumis & jenggot detail dengan razor.",
    "duration": "20 Min",
    "price": "Rp 20.000"
  },
  {
    "id": "PKG-05",
    "name": "Hair Wash",
    "desc": "Cuci rambut bersih & segar dengan sampo studio.",
    "duration": "15 Min",
    "price": "Rp 20.000"
  },
  {
    "id": "PKG-06",
    "name": "Black Coloring",
    "desc": "Pewarnaan rambut hitam natural merata.",
    "duration": "45 Min",
    "price": "Rp 80.000"
  },
  {
    "id": "PKG-07",
    "name": "Hair Coloring (Starts From)",
    "desc": "Pewarnaan rambut fashion/editorial (mulai dari Rp 350k).",
    "duration": "90 Min",
    "price": "Rp 350.000"
  },
  {
    "id": "PKG-08",
    "name": "Highlights (Starts From)",
    "desc": "Pewarnaan highlight dimensi rambut (mulai dari Rp 250k).",
    "duration": "90 Min",
    "price": "Rp 250.000"
  },
  {
    "id": "PKG-09",
    "name": "Hair Bleaching (Starts From)",
    "desc": "Bleaching rambut aman & merata (mulai dari Rp 150k).",
    "duration": "60 Min",
    "price": "Rp 150.000"
  },
  {
    "id": "PKG-10",
    "name": "Hair Perming",
    "desc": "Pengeritingan/tekstur rambut modern tahan lama.",
    "duration": "90 Min",
    "price": "Rp 300.000"
  },
  {
    "id": "PKG-11",
    "name": "Creambath",
    "desc": "Perawatan nutrisi rambut & pijat relaksasi kulit kepala.",
    "duration": "45 Min",
    "price": "Rp 70.000"
  },
  {
    "id": "PKG-12",
    "name": "Cornrow (Starts From)",
    "desc": "Kepang cornrow rapi & presisi (mulai dari Rp 450k).",
    "duration": "120 Min",
    "price": "Rp 450.000"
  },
  {
    "id": "PKG-13",
    "name": "Braid Box (Starts From)",
    "desc": "Kepang braid box stylish (mulai dari Rp 450k).",
    "duration": "120 Min",
    "price": "Rp 450.000"
  },
  {
    "id": "PKG-14",
    "name": "Head Shave",
    "desc": "Cukur bersih kepala dengan hot towel & aftershave.",
    "duration": "30 Min",
    "price": "Rp 80.000"
  }
]);

  useEffect(() => {
    try {
      const savedPromos = localStorage.getItem("monokrom_promo_codes");
      if (savedPromos) {
        const parsed = JSON.parse(savedPromos) as PromoCode[];
        if (Array.isArray(parsed)) {
          setActivePromos(parsed.filter((p) => p.isActive));
        }
      }
      const savedCapsters = localStorage.getItem("monokrom_registered_capsters");
      if (savedCapsters) {
        const parsedCapsters = JSON.parse(savedCapsters);
        if (Array.isArray(parsedCapsters)) setRegisteredCapsters(parsedCapsters);
      }
      const savedBkgs = localStorage.getItem("monokrom_bookings");
      if (savedBkgs) {
        const parsedBkgs = JSON.parse(savedBkgs);
        if (Array.isArray(parsedBkgs)) setStoredBookings(parsedBkgs);
      }
      const savedReviews = localStorage.getItem("monokrom_capster_reviews");
      if (savedReviews) {
        const parsedReviews = JSON.parse(savedReviews);
        if (Array.isArray(parsedReviews)) setCapsterReviews(parsedReviews);
      }
      const seeded = localStorage.getItem("monokrom_pricelist_v1");
      const savedPkgs = localStorage.getItem("monokrom_packages");
      if (seeded && savedPkgs) {
        const parsedPkgs = JSON.parse(savedPkgs) as Array<{
          id: string;
          name: string;
          desc: string;
          duration: string;
          price: number;
        }>;
        if (Array.isArray(parsedPkgs) && parsedPkgs.length > 0) {
          const mainPkgs = parsedPkgs.filter((p) => !p.id.startsWith("ADD-") && p.duration.toLowerCase() !== "add-on");
          const addonPkgs = parsedPkgs.filter((p) => p.id.startsWith("ADD-") || p.duration.toLowerCase() === "add-on");
          if (mainPkgs.length > 0) {
            setServicesList(
              mainPkgs.map((p) => ({
                id: p.id,
                name: p.name,
                desc: p.desc,
                duration: p.duration,
                price: `Rp ${p.price.toLocaleString("id-ID")}`,
              }))
            );
            setSelectedService(mainPkgs[0].id);
          }
          setAddonList(
            addonPkgs.map((p) => ({
              id: p.id,
              name: p.name,
              desc: p.desc,
              duration: p.duration,
              price: `Rp ${p.price.toLocaleString("id-ID")}`,
            }))
          );
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, []);


  useEffect(() => {
    const loadPublicDataFromDb = async () => {
      try {
        const [capRes, pkgRes, promoRes, bkgRes, revRes, setRes] = await Promise.all([
          fetch("/api/capsters", { cache: "no-store" }),
          fetch("/api/packages", { cache: "no-store" }),
          fetch("/api/promos", { cache: "no-store" }),
          fetch("/api/bookings", { cache: "no-store" }),
          fetch("/api/reviews", { cache: "no-store" }),
          fetch("/api/settings", { cache: "no-store" }),
        ]);

        if (setRes.ok) {
          const d = await setRes.json();
          if (d.ok && d.settings) {
            setBranchWaNumbers({
              cabang1: String(d.settings.whatsappCabang1 || ""),
              cabang2: String(d.settings.whatsappCabang2 || ""),
            });
            if (Array.isArray(d.settings.closedDates)) {
              setClosedDates(d.settings.closedDates);
            }
          }
        }

        if (capRes.ok) {
          const d = await capRes.json();
          if (d.ok && Array.isArray(d.capsters)) setRegisteredCapsters(d.capsters);
        }
        if (revRes.ok) {
          const d = await revRes.json();
          if (d.ok && Array.isArray(d.reviews)) setCapsterReviews(d.reviews);
        }
        if (pkgRes.ok) {
          const d = await pkgRes.json();
          if (d.ok && Array.isArray(d.packages) && d.packages.length > 0) {
            const mainPkgs = d.packages.filter((p: { id: string; duration: string }) => !p.id.startsWith("ADD-") && p.duration.toLowerCase() !== "add-on");
            const addonPkgs = d.packages.filter((p: { id: string; duration: string }) => p.id.startsWith("ADD-") || p.duration.toLowerCase() === "add-on");
            if (mainPkgs.length > 0) {
              setServicesList(
                mainPkgs.map((p: { id: string; name: string; desc: string; duration: string; price: number; branchId?: string }) => ({
                  id: p.id,
                  name: p.name,
                  desc: p.desc,
                  duration: p.duration,
                  price: `Rp ${p.price.toLocaleString("id-ID")}`,
                  branchId: (p.branchId === "cabang1" || p.branchId === "cabang2" ? p.branchId : "all") as "all" | "cabang1" | "cabang2",
                }))
              );
              setSelectedService(mainPkgs[0].id);
            }
            if (addonPkgs.length > 0) {
              setAddonList(
                addonPkgs.map((p: { id: string; name: string; desc: string; duration: string; price: number }) => ({
                  id: p.id,
                  name: p.name,
                  desc: p.desc,
                  duration: p.duration,
                  price: `Rp ${p.price.toLocaleString("id-ID")}`,
                }))
              );
            }
          }
        }
        if (promoRes.ok) {
          const d = await promoRes.json();
          if (d.ok && Array.isArray(d.promos)) setActivePromos(d.promos);
        }
        if (bkgRes.ok) {
          const d = await bkgRes.json();
          if (d.ok && Array.isArray(d.bookings)) setStoredBookings(d.bookings);
        }
      } catch (err) {
        console.error("Landing DB sync error:", err);
      }
    };
    loadPublicDataFromDb();
  }, []);

  const handleCopyPromo = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedPromoCode(code);
    setTimeout(() => setCopiedPromoCode(null), 2000);
  };

  const handleSubmitCapsterReview = (e: React.FormEvent) => {
    e.preventDefault();
    const targetCap = registeredCapsters.find((c) => c.id === reviewForm.capsterId);
    if (!targetCap || !reviewForm.customerName.trim() || !reviewForm.comment.trim()) {
      return;
    }

    const newRev: CapsterReviewItem = {
      id: `REV-${Date.now().toString().slice(-5)}`,
      capsterId: targetCap.id,
      capsterName: targetCap.name,
      branchId: reviewForm.branchId,
      customerName: reviewForm.customerName.trim(),
      rating: Number(reviewForm.rating) || 5,
      date: new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }),
      serviceName: reviewForm.serviceName || "Haircut",
      comment: reviewForm.comment.trim(),
      tags: [Number(reviewForm.rating) >= 5 ? "Sangat Memuaskan" : "Pelayanan Baik", targetCap.role],
    };

    const updated = [newRev, ...capsterReviews];
    setCapsterReviews(updated);
    fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newRev),
    }).catch(() => {});
    try {
      localStorage.setItem("monokrom_capster_reviews", JSON.stringify(updated));
    } catch (err) {
      console.error(err);
    }

    setReviewSubmittedMsg(`Terima kasih! Penilaian Anda untuk ${targetCap.name} (${targetCap.branchName}) telah dikirim.`);
    setReviewForm({
      ...reviewForm,
      capsterId: "",
      customerName: "",
      rating: 5,
      comment: "",
    });
    setTimeout(() => setReviewSubmittedMsg(""), 5000);
  };
  const [showAllReviews, setShowAllReviews] = useState<boolean>(false);
  const [likedReviews, setLikedReviews] = useState<Record<number, boolean>>({});

  const toggleLike = (id: number) => {
    setLikedReviews((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredReviews =
    reviewFilter === "all"
      ? REVIEWS
      : REVIEWS.filter((r) => r.tags.includes(reviewFilter));

  const displayedReviews = showAllReviews
    ? filteredReviews
    : filteredReviews.slice(0, 6);

  // Trigger subtle flash highlight on summary when user modifies booking options
  const triggerSummaryUpdate = () => {
    setIsUpdated(true);
    setTimeout(() => setIsUpdated(false), 500);
  };

  const scrollToSummary = () => {
    const lenis = (window as unknown as { __lenis?: { scrollTo: (target: string, opts?: object) => void } }).__lenis;
    if (lenis) {
      lenis.scrollTo("#booking-summary-card", { offset: -30, duration: 1.2 });
    } else {
      const el = document.getElementById("booking-summary-card");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  };

  useEffect(() => {
    const updateWibClock = () => {
      const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
      setNowMinutesWib(wib.getUTCHours() * 60 + wib.getUTCMinutes());
    };
    updateWibClock();
    const clockTimer = setInterval(updateWibClock, 60000);
    return () => clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    // Set default date to today (YYYY-MM-DD) & quick date buttons safely on client
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const dStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    setTodayStr(dStr);
    setSelectedDate(dStr);
    setCalendarYear(y);
    setCalendarMonth(m);

    if (!pageRef.current) return;

    // Target gallery cards for staggered 3D flip animation
    const cards = pageRef.current.querySelectorAll(".flip-card-item");

    gsap.set(cards, {
      opacity: 0,
      rotateY: -75,
      scale: 0.9,
      y: 12,
      transformPerspective: 1200,
      transformOrigin: "center center",
    });

    gsap.to(cards, {
      opacity: 1,
      rotateY: 0,
      scale: 1,
      y: 0,
      duration: 1.05,
      stagger: 0.09,
      ease: "power3.out",
      delay: 0.25,
    });
  }, []);

  const scrollToBooking = () => {
    const lenis = (window as unknown as { __lenis?: { scrollTo: (target: string, opts?: object) => void } }).__lenis;
    if (lenis) {
      lenis.scrollTo("#booking-section", { offset: 0, duration: 1.2 });
    } else {
      const el = document.getElementById("booking-section");
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }
  };

  const handleBookingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedDate && closedDates.includes(selectedDate)) {
      alert("Maaf, Monokrom Hair Studio sedang tutup/libur pada tanggal tersebut. Silakan pilih tanggal lain.");
      return;
    }
    if (isSlotTooSoon(selectedTime)) {
      alert("Booking hari ini minimal 2 jam dari waktu sekarang. Silakan pilih slot jam lain atau tanggal besok.");
      return;
    }

    const branchLabel =
      selectedBranch === "cabang1"
        ? "Cabang 1 — Jl. Raya Syeh Quro No.38, Karawang"
        : "Cabang 2 — Jl. Pinayungan, Telukjambe Timur, Karawang";

    const serviceObj = servicesList.find((s) => s.id === selectedService) || servicesList[0] || { id: "", name: "Belum ada paket", desc: "", duration: "-", price: "Rp 0" };
    const chosenAddonNames = addonList
      .filter((a) => selectedAddons.includes(a.id))
      .map((a) => a.name);
    const fullServiceText =
      chosenAddonNames.length > 0
        ? `${serviceObj.name} + ${chosenAddonNames.join(", ")}`
        : serviceObj.name;

    // Simpan ke localStorage agar langsung masuk ke Dashboard Cabang & memicu alarm notifikasi
    try {
      const existingRaw = localStorage.getItem("monokrom_bookings");
      const existingBookings = existingRaw ? JSON.parse(existingRaw) : [];
      const newBooking = {
        id: `BKG-${Date.now().toString().slice(-5)}`,
        customerName: clientName.trim() || "Pelanggan Studio",
        phone: clientPhone.trim() || "-",
        branchId: selectedBranch,
        branchName:
          selectedBranch === "cabang1"
            ? "Studio 1 — Syeh Quro"
            : "Studio 2 — Telukjambe",
        serviceName: fullServiceText,
        capsterName: "Menunggu Penentuan Studio",
        bookingDate: selectedDate || new Date().toISOString().split("T")[0],
        bookingTime: `${selectedTime} WIB`,
        status: "Menunggu",
        notes: clientNotes.trim() || "Booking via Landing Page",
        createdAt: `Hari Ini, ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} WIB`,
      };
      const updatedBookings = [newBooking, ...(Array.isArray(existingBookings) ? existingBookings : [])];
      localStorage.setItem("monokrom_bookings", JSON.stringify(updatedBookings));
      setStoredBookings(updatedBookings);
      fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newBooking),
      }).catch(() => {});
    } catch (err) {
      console.error(err);
    }

    const message =
      `*BOOKING APPOINTMENT — MONOKROM HAIR STUDIO*%0A` +
      `------------------------------------------%0A` +
      `*Nama:* ${encodeURIComponent(clientName || "Pelanggan")}%0A` +
      `*No. WhatsApp:* ${encodeURIComponent(clientPhone || "-")}%0A` +
      `*Cabang:* ${encodeURIComponent(branchLabel)}%0A` +
      `*Layanan:* ${encodeURIComponent(fullServiceText)} (${encodeURIComponent(serviceObj.price)})%0A` +
      `*Tanggal:* ${encodeURIComponent(selectedDate)}%0A` +
      `*Jam:* ${encodeURIComponent(selectedTime)} WIB%0A` +
      (clientNotes ? `*Catatan:* ${encodeURIComponent(clientNotes)}%0A` : "") +
      `------------------------------------------%0A` +
      `_Mohon konfirmasi ketersediaan jadwal. Terima kasih!_`;

    const rawWa = selectedBranch === "cabang2" ? branchWaNumbers.cabang2 : branchWaNumbers.cabang1;
    const cleanWa = rawWa.replace(/\D/g, "");
    const targetWa = cleanWa.startsWith("0") ? `62${cleanWa.slice(1)}` : cleanWa;
    window.open(
      targetWa ? `https://wa.me/${targetWa}?text=${message}` : `https://wa.me/?text=${message}`,
      "_blank"
    );
  };

  const branchCapsterCount = registeredCapsters.filter((c) => c.branchId === selectedBranch).length;
  const maxSlotCapacity = branchCapsterCount > 0 ? branchCapsterCount : 2;
  const getSlotBookedCount = (slot: string) =>
    storedBookings.filter(
      (b) =>
        b.branchId === selectedBranch &&
        b.bookingDate === selectedDate &&
        b.status !== "Dibatalkan" &&
        (b.bookingTime || "").startsWith(slot)
    ).length;

  const isSlotTooSoon = (slot: string, targetDate = selectedDate) => {
    if (!todayStr || targetDate !== todayStr || nowMinutesWib < 0) return false;
    const [h, m] = slot.split(":").map(Number);
    const slotMin = (h || 0) * 60 + (m || 0);
    return slotMin < nowMinutesWib + 120;
  };

  const activeService = servicesList.find((s) => s.id === selectedService) || servicesList[0] || { id: "", name: "Belum ada paket", desc: "", duration: "-", price: "Rp 0" };

  return (
    <div
      ref={pageRef}
      className="bg-white text-zinc-900 font-sans selection:bg-zinc-900 selection:text-white antialiased overflow-x-clip min-h-screen"
    >
      {/* =========================================================================
          SECTION 1: HERO SECTION
      ========================================================================= */}
      <div className="min-h-screen flex flex-col justify-between py-4 sm:py-6 px-3 sm:px-6">
        {/* Top Gallery Row: 2 Photos on Mobile, 4 Photos on Tablet/Desktop */}
        <section aria-label="Creative Visuals Top Gallery" className="w-full max-w-7xl mx-auto perspective-container">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {TOP_GALLERY.map((item) => (
              <div
                key={item.id}
                className={`flip-card-item relative aspect-[3/4] overflow-hidden bg-neutral-100 rounded-sm group cursor-pointer shadow-[3px_3px_0px_#0a0a0a] ${
                  item.mobile ? "block" : "hidden sm:block"
                }`}
              >
                <Image
                  src={item.src}
                  alt={item.alt}
                  fill
                  sizes="(max-width: 640px) 50vw, 25vw"
                  className="w-full h-full object-cover grayscale-image"
                  priority={item.id <= 2}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Center Hero Section */}
        <section className="w-full max-w-7xl mx-auto mt-8 mb-auto sm:my-auto pt-3 pb-8 sm:py-14 md:py-20 text-center select-none flex flex-col items-center justify-center">
          {/* Big Bold Headline: MONOKROM HAIR STUDIO */}
          <div className="w-full px-2 flex flex-col items-center justify-center">
            <SmoothBrandTitle className="brand-hero-title" />

            {/* Elegant Sub-headline Branding */}
            <div className="mt-4 sm:mt-7 text-center px-4 max-w-xl mx-auto">
              <h2 className="sub-brand-title text-xs sm:text-base md:text-lg uppercase tracking-[0.26em] sm:tracking-[0.3em] leading-relaxed">
                EDITORIAL HAIR ARTISTRY • CONTEMPORARY AESTHETICS
              </h2>
              <p className="mt-1.5 text-[10px] sm:text-xs uppercase tracking-[0.28em] text-neutral-400 font-light">
                Karawang (Syeh Quro &amp; Telukjambe)
              </p>
            </div>
          </div>

          {/* Action Buttons: BOOK JADWAL, CABANG 1, CABANG 2, INSTAGRAM */}
          <div className="w-full px-2 mt-6 sm:mt-10 flex flex-wrap items-center justify-center gap-3 max-w-2xl mx-auto">
            {/* Smooth Scroll to Booking Section */}
            <button
              onClick={scrollToBooking}
              className="w-full sm:w-auto px-8 sm:px-10 py-3.5 sm:py-4 bg-neutral-900 text-white text-xs sm:text-sm uppercase tracking-[0.22em] font-semibold hover:bg-neutral-800 active:scale-95 transition-all shadow-[4px_4px_0px_#0a0a0a] rounded-xl border border-neutral-900 cursor-pointer flex items-center justify-center gap-2 group"
            >
              <svg
                className="w-4 h-4 fill-none stroke-current stroke-[2] group-hover:scale-110 transition-transform"
                viewBox="0 0 24 24"
              >
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span>BOOK JADWAL</span>
            </button>

            {/* Cabang 1 Button */}
            <a
              href="https://maps.app.goo.gl/DkHWcr5at7KUSmh56?g_st=ic"
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 sm:px-7 py-3.5 sm:py-4 bg-white text-neutral-900 text-xs uppercase tracking-[0.2em] font-medium hover:bg-neutral-100 active:scale-95 transition-all shadow-[3px_3px_0px_#0a0a0a] rounded-xl border border-neutral-900 text-center min-w-[130px]"
            >
              CABANG 1
            </a>

            {/* Cabang 2 Button */}
            <a
              href="https://maps.app.goo.gl/iy3XtNkwZYRsdbW76?g_st=ic"
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 sm:px-7 py-3.5 sm:py-4 bg-white text-neutral-900 text-xs uppercase tracking-[0.2em] font-medium hover:bg-neutral-100 active:scale-95 transition-all shadow-[3px_3px_0px_#0a0a0a] rounded-xl border border-neutral-900 text-center min-w-[130px]"
            >
              CABANG 2
            </a>

            {/* Instagram Button */}
            <a
              href="https://www.instagram.com/monokromhairstudio?knvt=MWp5aDJjcDZjbDVoMw=="
              target="_blank"
              rel="noopener noreferrer"
              title="Instagram Resmi @monokromhairstudio"
              aria-label="Instagram Monokrom Hair Studio"
              className="w-[46px] h-[46px] sm:w-[48px] sm:h-[48px] bg-neutral-950 text-white hover:bg-neutral-800 border-2 border-neutral-950 shadow-[3px_3px_0px_#525252] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none active:scale-95 transition-all shadow-[3px_3px_0px_#0a0a0a] rounded-xl border border-neutral-900 flex items-center justify-center group flex-shrink-0"
            >
              <svg
                className="w-4 h-4 fill-none stroke-current stroke-[2] group-hover:scale-110 transition-transform"
                viewBox="0 0 24 24"
              >
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
              </svg>
            </a>
          </div>

          {/* Mobile Bottom Gallery: UKURAN, ASPECT RATIO & LEBAR PERSIS SAMA 100% DENGAN GALERI ATAS */}
          <div className="w-full mt-7 block sm:hidden perspective-container">
            <div className="grid grid-cols-2 gap-3">
              {TOP_GALLERY.filter((item) => !item.mobile).map((item) => (
                <div
                  key={`mobile-extra-${item.id}`}
                  className="flip-card-item relative aspect-[3/4] overflow-hidden bg-neutral-100 rounded-sm group cursor-pointer shadow-[3px_3px_0px_#0a0a0a]"
                >
                  <Image
                    src={item.src}
                    alt={item.alt}
                    fill
                    sizes="(max-width: 640px) 50vw, 25vw"
                    className="w-full h-full object-cover grayscale-image"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Subtle Indicator Down */}
        <div className="w-full text-center pb-2 flex flex-col items-center justify-center">
          <button
            onClick={scrollToBooking}
            className="text-[11px] uppercase tracking-[0.25em] text-neutral-400 hover:text-neutral-900 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <span>SCROLL FOR RESERVATION</span>
            <svg className="w-3.5 h-3.5 animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </div>

      {/* =========================================================================
          PROMO & VOUCHER CARDS SECTION (CLEAN MONOCHROME CARDS)
      ========================================================================= */}
      {activePromos.length > 0 && (
        <section
          id="promo-section"
          className="w-full bg-[#f4f4f0] border-y-2 border-neutral-950 py-12 sm:py-16 px-4 sm:px-8"
        >
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
              <div>
                <span className="inline-block text-[10px] font-semibold uppercase tracking-[0.3em] text-neutral-500 mb-1.5 border-b border-neutral-300 pb-1">
                  MONOKROM VOUCHER • PROMO SPESIAL
                </span>
                <h2 className="font-serif text-2xl sm:text-3xl uppercase tracking-wider text-neutral-900 mt-1">
                  Kode Promo &amp; Voucher Studio
                </h2>
              </div>
              <p className="text-xs text-neutral-500 max-w-md">
                Salin kode voucher pilihan Anda dan tunjukkan kepada kasir studio saat pembayaran.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {activePromos.map((promo) => (
                <div
                  key={promo.id}
                  className="bg-white border-2 border-neutral-950 rounded-xl p-5 shadow-[4px_4px_0px_#0a0a0a] hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[6px_6px_0px_#0a0a0a] transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="px-2.5 py-1 bg-neutral-950 text-white font-mono font-bold text-xs tracking-wider rounded-xl">
                        {promo.code}
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-xl bg-neutral-100 text-neutral-700 border-2 border-neutral-950">
                        {promo.branchId === "all"
                          ? "Semua Studio"
                          : promo.branchId === "cabang1"
                          ? "Studio 1 Syeh Quro"
                          : "Studio 2 Telukjambe"}
                      </span>
                    </div>

                    <h3 className="font-serif text-base font-bold text-neutral-900 leading-snug">
                      {promo.title}
                    </h3>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-xl font-bold font-serif text-neutral-950">
                        {promo.type === "percentage"
                          ? `Diskon ${promo.discountValue}%`
                          : `Potongan Rp ${promo.discountValue.toLocaleString("id-ID")}`}
                      </span>
                      {promo.type === "percentage" && promo.maxDiscount ? (
                        <span className="text-[11px] text-neutral-500">
                          (Maks. Rp {promo.maxDiscount.toLocaleString("id-ID")})
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-5 pt-3 border-t border-neutral-100 flex items-center justify-between gap-2 text-[11px]">
                    <div className="text-neutral-500">
                      <span className="block">Min. Belanja: Rp {promo.minOrder.toLocaleString("id-ID")}</span>
                      <span className="block text-[10px] text-neutral-400">Berlaku s/d {promo.validUntil}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyPromo(promo.code)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        copiedPromoCode === promo.code
                          ? "bg-emerald-600 text-white"
                          : "bg-neutral-950 text-white hover:bg-neutral-800 border-2 border-neutral-950 shadow-[3px_3px_0px_#525252] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                      }`}
                    >
                      {copiedPromoCode === promo.code ? "Tersalin" : "Salin Kode"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* =========================================================================
          SECTION 2: BOOKING RESERVATION SECTION
      ========================================================================= */}
      <section
        id="booking-section"
        className="w-full border-t border-neutral-200 bg-neutral-50/60 py-16 sm:py-24 px-4 sm:px-8"
      >
        <div className="max-w-7xl mx-auto">
          {/* Section Header */}
          <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
            <span className="inline-block text-[10px] sm:text-xs font-semibold uppercase tracking-[0.3em] text-neutral-500 mb-2 border-b border-neutral-300 pb-1">
              RESERVATIONS
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl uppercase tracking-wider text-neutral-900 mt-2">
              Book Your Appointment
            </h2>
            <p className="mt-3 text-xs sm:text-sm text-neutral-500 uppercase tracking-widest leading-relaxed">
              Pilih cabang, tentukan layanan pilihan, dan pilih waktu terbaik untuk sesi styling Anda.
            </p>
          </div>

          <form onSubmit={handleBookingSubmit}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              {/* Left Column: Booking Form Steps (8 Cols) */}
              <div className="lg:col-span-8 flex flex-col gap-10">
                {/* STEP 1: Pilih Cabang */}
                <div className="bg-white p-6 sm:p-8 border-2 border-neutral-950 rounded-xl shadow-[4px_4px_0px_#0a0a0a]">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="w-7 h-7 rounded-xl bg-neutral-950 text-white text-xs flex items-center justify-center font-bold border-2 border-neutral-950 shadow-[2px_2px_0px_#525252]">
                      1
                    </span>
                    <h3 className="font-serif text-lg sm:text-xl uppercase tracking-wider text-neutral-900">
                      PILIH CABANG STUDIO
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Cabang 1 */}
                    <div
                      onClick={() => {
                        setSelectedBranch("cabang1");
                        triggerSummaryUpdate();
                      }}
                      className={`p-5 border rounded-xl cursor-pointer transition-all relative ${
                        selectedBranch === "cabang1"
                          ? "border-neutral-900 bg-neutral-900 text-white shadow-[4px_4px_0px_#0a0a0a]"
                          : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-lg font-bold ${
                            selectedBranch === "cabang1"
                              ? "bg-white text-neutral-900"
                              : "bg-neutral-100 text-neutral-600"
                          }`}
                        >
                          STUDIO 1
                        </span>
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                            selectedBranch === "cabang1" ? "border-white bg-white" : "border-neutral-400"
                          }`}
                        >
                          {selectedBranch === "cabang1" && (
                            <span className="w-2 h-2 rounded-full bg-neutral-900" />
                          )}
                        </div>
                      </div>
                      <h4 className="font-serif text-base uppercase tracking-wider mt-3 font-semibold">
                        Syeh Quro, Karawang
                      </h4>
                      <p
                        className={`text-xs mt-1.5 leading-relaxed ${
                          selectedBranch === "cabang1" ? "text-neutral-300" : "text-neutral-500"
                        }`}
                      >
                        Jl. Raya Syeh Quro No.38, RT.03/RW.018, Karawang
                      </p>
                      <a
                        href="https://maps.app.goo.gl/DkHWcr5at7KUSmh56?g_st=ic"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`inline-flex items-center gap-1 text-[11px] underline mt-3 uppercase tracking-wider ${
                          selectedBranch === "cabang1"
                            ? "text-neutral-300 hover:text-white"
                            : "text-neutral-600 hover:text-neutral-900"
                        }`}
                      >
                        <span>Lihat Lokasi Maps</span>
                        <span>↗</span>
                      </a>
                    </div>

                    {/* Cabang 2 */}
                    <div
                      onClick={() => {
                        setSelectedBranch("cabang2");
                        triggerSummaryUpdate();
                      }}
                      className={`p-5 border rounded-xl cursor-pointer transition-all relative ${
                        selectedBranch === "cabang2"
                          ? "border-neutral-900 bg-neutral-900 text-white shadow-[4px_4px_0px_#0a0a0a]"
                          : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-lg font-bold ${
                            selectedBranch === "cabang2"
                              ? "bg-white text-neutral-900"
                              : "bg-neutral-100 text-neutral-600"
                          }`}
                        >
                          STUDIO 2
                        </span>
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                            selectedBranch === "cabang2" ? "border-white bg-white" : "border-neutral-400"
                          }`}
                        >
                          {selectedBranch === "cabang2" && (
                            <span className="w-2 h-2 rounded-full bg-neutral-900" />
                          )}
                        </div>
                      </div>
                      <h4 className="font-serif text-base uppercase tracking-wider mt-3 font-semibold">
                        Telukjambe, Karawang
                      </h4>
                      <p
                        className={`text-xs mt-1.5 leading-relaxed ${
                          selectedBranch === "cabang2" ? "text-neutral-300" : "text-neutral-500"
                        }`}
                      >
                        Jl. Pinayungan, RT.02/RW.01 Telukjambe Timur, Karawang
                      </p>
                      <a
                        href="https://maps.app.goo.gl/iy3XtNkwZYRsdbW76?g_st=ic"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`inline-flex items-center gap-1 text-[11px] underline mt-3 uppercase tracking-wider ${
                          selectedBranch === "cabang2"
                            ? "text-neutral-300 hover:text-white"
                            : "text-neutral-600 hover:text-neutral-900"
                        }`}
                      >
                        <span>Lihat Lokasi Maps</span>
                        <span>↗</span>
                      </a>
                    </div>
                  </div>
                  {/* Read-Only Tim Capster Bertugas di Cabang Terpilih */}
                  <div className="mt-5 pt-5 border-t border-neutral-100">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
                      <span className="text-[11px] uppercase tracking-[0.2em] font-bold text-neutral-700">
                        TIM CAPSTER DI {selectedBranch === "cabang1" ? "STUDIO 1 (SYEH QURO)" : "STUDIO 2 (TELUKJAMBE)"}
                      </span>
                      <span className="text-[10px] text-neutral-400">
                        Info Tim Studio (Penentuan capster dilakukan saat kedatangan)
                      </span>
                    </div>

                    {registeredCapsters.filter((c) => c.branchId === selectedBranch).length === 0 ? (
                      <div className="p-3.5 bg-neutral-50 border border-dashed border-neutral-200 rounded-xl text-xs text-neutral-500 text-center">
                        Belum ada capster terdaftar di cabang ini.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 select-none pointer-events-none">
                        {registeredCapsters
                          .filter((c) => c.branchId === selectedBranch)
                          .map((cap) => {
                            const reviewsForCap = capsterReviews.filter(
                              (r) =>
                                r.capsterId === cap.id ||
                                r.capsterName.toLowerCase() === cap.name.toLowerCase()
                            );
                            const avgRating =
                              reviewsForCap.length > 0
                                ? reviewsForCap.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) /
                                  reviewsForCap.length
                                : 0;

                            return (
                              <div
                                key={cap.id}
                                className="bg-white border-2 border-neutral-950 rounded-xl overflow-hidden shadow-[3px_3px_0px_#0a0a0a] flex flex-col"
                              >
                                <div className="h-36 sm:h-40 w-full bg-neutral-100 border-b-2 border-neutral-950 overflow-hidden">
                                  <img
                                    src={cap.photoUrl || "/images/monokromlogo.jpeg"}
                                    alt={cap.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="p-3 text-center min-w-0 flex-1 flex flex-col justify-between">
                                  <div>
                                    <span className="text-xs sm:text-sm font-bold text-neutral-900 block truncate">
                                      {cap.name}
                                    </span>
                                    <span className="text-[10px] text-neutral-500 block truncate mt-0.5">
                                      {cap.role}
                                    </span>
                                  </div>
                                  <div className="mt-2 pt-2 border-t border-neutral-200 flex items-center justify-center gap-1">
                                    {reviewsForCap.length > 0 ? (
                                      <>
                                        <svg
                                          className="w-3.5 h-3.5 text-amber-500 flex-shrink-0"
                                          viewBox="0 0 20 20"
                                          fill="currentColor"
                                        >
                                          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                        </svg>
                                        <span className="text-[11px] font-bold text-neutral-900">
                                          {avgRating.toFixed(1)}
                                        </span>
                                        <span className="text-[10px] text-neutral-500">
                                          ({reviewsForCap.length} ulasan)
                                        </span>
                                      </>
                                    ) : (
                                      <span className="text-[10px] text-neutral-400 font-medium">
                                        Belum ada penilaian
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>

                {/* STEP 2: Pilih Layanan */}
                <div className="bg-white p-6 sm:p-8 border-2 border-neutral-950 rounded-xl shadow-[4px_4px_0px_#0a0a0a]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-xl bg-neutral-950 text-white text-xs flex items-center justify-center font-bold border-2 border-neutral-950 shadow-[2px_2px_0px_#525252]">
                        2
                      </span>
                      <h3 className="font-serif text-lg sm:text-xl uppercase tracking-wider text-neutral-900">
                        PILIH LAYANAN STYLING
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "all", label: "Semua" },
                          { id: "service", label: "Potong & Perawatan" },
                          { id: "coloring", label: "Coloring & Bleaching" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setLandingCatalogTab(tab.id)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                            landingCatalogTab === tab.id
                              ? "bg-neutral-950 text-white border-neutral-950 shadow-[2px_2px_0px_#525252]"
                              : "bg-white text-neutral-600 border-neutral-300 hover:border-neutral-900 hover:text-neutral-900"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const sortedForBranch = sortPackagesList(
                      servicesList
                        .filter((srv) => (srv.branchId || "all") === "all" || srv.branchId === selectedBranch)
                        .map((srv) => ({
                          id: srv.id,
                          name: srv.name,
                          desc: srv.desc,
                          duration: srv.duration,
                          displayPrice: srv.price,
                          price: Number(String(srv.price).replace(/\D/g, "")) || 0,
                        }))
                    );
                    const regularServices = sortedForBranch.filter((srv) => !isColoringPackage(srv.name));
                    const coloringServices = sortedForBranch.filter((srv) => isColoringPackage(srv.name));

                    const renderServiceCard = (srv: (typeof sortedForBranch)[number]) => {
                      const isSelected = selectedService === srv.id;
                      return (
                        <div
                          key={srv.id}
                          onClick={() => {
                            setSelectedService(srv.id);
                            triggerSummaryUpdate();
                          }}
                          className={`p-4 border rounded-xl transition-all cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? "border-neutral-900 bg-neutral-900 text-white shadow-[3px_3px_0px_#0a0a0a]"
                              : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400"
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="font-semibold text-xs sm:text-sm uppercase tracking-wide">
                                {srv.name}
                              </h4>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-lg uppercase tracking-wider font-medium flex-shrink-0 ${
                                  isSelected ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-600"
                                }`}
                              >
                                {srv.duration}
                              </span>
                            </div>
                            <p
                              className={`text-[11px] mt-2 leading-relaxed ${
                                isSelected ? "text-neutral-300" : "text-neutral-500"
                              }`}
                            >
                              {srv.desc}
                            </p>
                          </div>
                          <div className="mt-4 pt-2.5 border-t border-neutral-200/40 flex items-center justify-between">
                            <span className="font-serif text-xs sm:text-sm font-bold tracking-wider">
                              {srv.displayPrice}
                            </span>
                            <span className="text-[10px] uppercase tracking-widest font-medium">
                              {isSelected ? "TERPILIH " : "PILIH +"}
                            </span>
                          </div>
                        </div>
                      );
                    };

                    return (
                      <div className="space-y-6">
                        {(landingCatalogTab === "all" || landingCatalogTab === "service") && (
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <span className="text-[11px] font-extrabold uppercase tracking-widest text-neutral-700">
                                Potong &amp; Perawatan
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-neutral-100 text-neutral-600 border border-neutral-200">
                                {regularServices.length} Layanan
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                              {regularServices.map(renderServiceCard)}
                            </div>
                          </div>
                        )}

                        {(landingCatalogTab === "all" || landingCatalogTab === "coloring") &&
                          coloringServices.length > 0 && (
                            <div className="pt-2 border-t border-neutral-200">
                              <div className="flex items-center justify-between mb-3">
                                <span className="text-[11px] font-extrabold uppercase tracking-widest text-neutral-700">
                                  Coloring &amp; Bleaching
                                </span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-neutral-950 text-white">
                                  {coloringServices.length} Layanan
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                {coloringServices.map(renderServiceCard)}
                              </div>
                            </div>
                          )}
                      </div>
                    );
                  })()}
                </div>

                {/* STEP 3: Pilih Tanggal & Jam */}
                <div className="bg-white p-6 sm:p-8 border-2 border-neutral-950 rounded-xl shadow-[4px_4px_0px_#0a0a0a]">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="w-7 h-7 rounded-xl bg-neutral-950 text-white text-xs flex items-center justify-center font-bold border-2 border-neutral-950 shadow-[2px_2px_0px_#525252]">
                      3
                    </span>
                    <h3 className="font-serif text-lg sm:text-xl uppercase tracking-wider text-neutral-900">
                      PILIH TANGGAL &amp; JAM
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-6">
                    {/* Custom Monochrome Neo-Brutalist Calendar (Click-to-Open) */}
                    <div className="sm:col-span-5 flex flex-col gap-2 relative">
                      <label className="text-[11px] uppercase tracking-widest font-extrabold text-neutral-950">
                        Tentukan Tanggal Kunjungan:
                      </label>

                      <button
                        type="button"
                        onClick={() => setIsCalendarOpen(!isCalendarOpen)}
                        className="w-full px-4 py-3 bg-white border-2 border-neutral-950 font-mono font-bold text-xs sm:text-sm text-neutral-950 rounded-xl cursor-pointer shadow-[3px_3px_0px_#0a0a0a] flex items-center justify-between hover:bg-[#f4f4f0] transition-colors"
                      >
                        <span>{selectedDate || "Pilih Tanggal"}</span>
                        <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </button>

                      {isCalendarOpen && (
                        <div
                          onClick={() => setIsCalendarOpen(false)}
                          className="fixed inset-0 z-50 bg-neutral-950/75 backdrop-blur-xs flex items-center justify-center p-4"
                        >
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-w-sm bg-white p-5 border-2 border-neutral-950 shadow-[6px_6px_0px_#0a0a0a]"
                          >
                            {/* Modal Title + Close */}
                            <div className="flex items-center justify-between pb-3 mb-3 border-b-2 border-neutral-950">
                              <span className="font-serif text-sm font-extrabold uppercase tracking-wider text-neutral-950">
                                Pilih Tanggal Kunjungan
                              </span>
                              <button
                                type="button"
                                onClick={() => setIsCalendarOpen(false)}
                                className="w-7 h-7 border-2 border-neutral-950 bg-[#f4f4f0] hover:bg-neutral-950 hover:text-white font-bold text-sm flex items-center justify-center cursor-pointer"
                              >
                                ×
                              </button>
                            </div>

                            {/* Calendar Month Header */}
                            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b-2 border-neutral-950">
                              <button
                                type="button"
                                onClick={() => {
                                  if (calendarMonth === 0) {
                                    setCalendarMonth(11);
                                    setCalendarYear((y) => y - 1);
                                  } else {
                                    setCalendarMonth((m) => m - 1);
                                  }
                                }}
                                className="w-8 h-8 border-2 border-neutral-950 bg-[#f4f4f0] hover:bg-neutral-950 hover:text-white font-bold text-xs flex items-center justify-center cursor-pointer"
                              >
                                &lt;
                              </button>
                              <span className="font-serif text-xs sm:text-sm font-extrabold uppercase tracking-widest text-neutral-950">
                                {[
                                  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
                                  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
                                ][calendarMonth]} {calendarYear}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (calendarMonth === 11) {
                                    setCalendarMonth(0);
                                    setCalendarYear((y) => y + 1);
                                  } else {
                                    setCalendarMonth((m) => m + 1);
                                  }
                                }}
                                className="w-8 h-8 border-2 border-neutral-950 bg-[#f4f4f0] hover:bg-neutral-950 hover:text-white font-bold text-xs flex items-center justify-center cursor-pointer"
                              >
                                &gt;
                              </button>
                            </div>

                            {/* Weekday Headers */}
                            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-extrabold uppercase text-neutral-500 mb-1.5">
                              <span>Min</span>
                              <span>Sen</span>
                              <span>Sel</span>
                              <span>Rab</span>
                              <span>Kam</span>
                              <span>Jum</span>
                              <span>Sab</span>
                            </div>

                            {/* Days Grid */}
                            <div className="grid grid-cols-7 gap-1">
                              {(() => {
                                const firstDay = new Date(calendarYear, calendarMonth, 1).getDay();
                                const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
                                const cells = [];
                                for (let i = 0; i < firstDay; i++) {
                                  cells.push(<div key={`empty-${i}`} className="h-9" />);
                                }
                                for (let d = 1; d <= daysInMonth; d++) {
                                  const dateVal = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                                  const isPast = todayStr ? dateVal < todayStr : false;
                                  const isClosedDay = closedDates.includes(dateVal);
                                  const isDisabledDate = isPast || isClosedDay;
                                  const isSelectedDate = selectedDate === dateVal;
                                  const isToday = todayStr === dateVal;
                                  cells.push(
                                    <button
                                      key={dateVal}
                                      type="button"
                                      disabled={isDisabledDate}
                                      title={isClosedDay ? "Studio Tutup / Libur" : undefined}
                                      onClick={() => {
                                        setSelectedDate(dateVal);
                                        setIsCalendarOpen(false);
                                        if (isSlotTooSoon(selectedTime, dateVal)) {
                                          const firstValid = TIME_SLOTS.find(
                                            (slot) => !isSlotTooSoon(slot, dateVal) && getSlotBookedCount(slot) < maxSlotCapacity
                                          );
                                          if (firstValid) setSelectedTime(firstValid);
                                        }
                                        triggerSummaryUpdate();
                                      }}
                                      className={`h-9 text-xs font-mono font-bold border transition-all flex items-center justify-center ${
                                        isClosedDay
                                          ? "bg-rose-50 text-rose-400 border-rose-200 line-through cursor-not-allowed"
                                          : isPast
                                          ? "border-transparent text-neutral-300 cursor-not-allowed"
                                          : isSelectedDate
                                          ? "bg-neutral-950 text-white border-2 border-neutral-950 shadow-[2px_2px_0px_#525252] cursor-pointer"
                                          : isToday
                                          ? "bg-[#f4f4f0] text-neutral-950 border-2 border-neutral-950 font-extrabold cursor-pointer hover:bg-neutral-200"
                                          : "bg-white text-neutral-900 border-neutral-200 hover:border-neutral-950 cursor-pointer"
                                      }`}
                                    >
                                      {d}
                                    </button>
                                  );
                                }
                                return cells;
                              })()}
                            </div>
                          </div>
                        </div>
                      )}

                      <p className="text-[10px] text-neutral-600 font-bold uppercase tracking-widest mt-1">
                        * Jam Operasional: 10.00 – 21.00 WIB • Kapasitas: {maxSlotCapacity} Kursi/Jam
                      </p>
                    </div>

                    {/* Time Slots with Auto Capacity Lock (7 Cols) */}
                    <div className="sm:col-span-7 flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] uppercase tracking-widest font-extrabold text-neutral-950">
                          Pilih Slot Jam Kunjungan:
                        </label>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-neutral-950 text-white">
                          MAX {maxSlotCapacity} BOOKING / JAM
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                        {TIME_SLOTS.map((t) => {
                          const bookedCount = getSlotBookedCount(t);
                          const isFull = bookedCount >= maxSlotCapacity;
                          const tooSoon = isSlotTooSoon(t);
                          const isDisabled = isFull || tooSoon;
                          const isSelected = selectedTime === t && !isDisabled;
                          return (
                            <button
                              key={t}
                              type="button"
                              disabled={isDisabled}
                              onClick={() => {
                                if (isDisabled) return;
                                setSelectedTime(t);
                                triggerSummaryUpdate();
                              }}
                              className={`py-2 px-1.5 border-2 text-center transition-all rounded-xl flex flex-col items-center justify-center ${
                                isDisabled
                                  ? "bg-neutral-200 text-neutral-500 border-neutral-400 cursor-not-allowed opacity-75"
                                  : isSelected
                                  ? "bg-neutral-950 text-white border-neutral-950 shadow-[3px_3px_0px_#525252] cursor-pointer"
                                  : "bg-white text-neutral-950 border-neutral-950 hover:bg-neutral-100 shadow-[2px_2px_0px_#0a0a0a] cursor-pointer"
                              }`}
                            >
                              <span className={`text-xs font-mono font-extrabold ${isDisabled ? "line-through" : ""}`}>
                                {t}
                              </span>
                              <span
                                className={`text-[9px] font-bold uppercase tracking-wider mt-0.5 ${
                                  isFull
                                    ? "text-rose-700"
                                    : tooSoon
                                    ? "text-neutral-600"
                                    : isSelected
                                    ? "text-neutral-300"
                                    : "text-neutral-500"
                                }`}
                              >
                                {isFull
                                  ? `PENUH (${bookedCount}/${maxSlotCapacity})`
                                  : tooSoon
                                  ? "TIDAK TERSEDIA"
                                  : `Sisa ${maxSlotCapacity - bookedCount}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-neutral-500 font-medium mt-1">
                        * Booking hari ini minimal 2 jam dari waktu sekarang agar tidak bertumpuk dengan pelanggan walk-in.
                      </p>
                    </div>
                  </div>
                </div>

                {/* STEP 4: Informasi Pelanggan */}
                <div className="bg-white p-6 sm:p-8 border-2 border-neutral-950 rounded-xl shadow-[4px_4px_0px_#0a0a0a]">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="w-7 h-7 rounded-xl bg-neutral-950 text-white text-xs flex items-center justify-center font-bold border-2 border-neutral-950 shadow-[2px_2px_0px_#525252]">
                      4
                    </span>
                    <h3 className="font-serif text-lg sm:text-xl uppercase tracking-wider text-neutral-900">
                      INFORMASI PELANGGAN
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] uppercase tracking-widest font-semibold text-neutral-700 mb-1.5">
                        Nama Lengkap *
                      </label>
                      <input
                        type="text"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Contoh: Krisna Dipa"
                        required
                        className="w-full px-4 py-3 bg-neutral-50 border-2 border-neutral-950 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] uppercase tracking-widest font-semibold text-neutral-700 mb-1.5">
                        No. WhatsApp *
                      </label>
                      <input
                        type="tel"
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        placeholder="Contoh: 081234567890"
                        required
                        className="w-full px-4 py-3 bg-neutral-50 border-2 border-neutral-950 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="mt-4">
                    <label className="block text-[11px] uppercase tracking-widest font-semibold text-neutral-700 mb-1.5">
                      Catatan Khusus / Preferensi Barber (Opsional)
                    </label>
                    <textarea
                      value={clientNotes}
                      onChange={(e) => setClientNotes(e.target.value)}
                      rows={2}
                      placeholder="Tuliskan jika ada permintaan khusus atau gaya potongan rambut yang diinginkan..."
                      className="w-full px-4 py-2.5 bg-neutral-50 border-2 border-neutral-950 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 rounded-xl resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Sticky Booking Summary Card (4 Cols) */}
              <div className="lg:col-span-4 lg:sticky lg:top-8 self-start z-20">
                <div
                  id="booking-summary-card"
                  className={`bg-neutral-900 text-white p-6 sm:p-8 border border-neutral-900 rounded-xl shadow-xl transition-all duration-300 ${
                    isUpdated ? "ring-2 ring-white/60 scale-[1.01]" : ""
                  }`}
                >
                  <span className="text-[10px] uppercase tracking-[0.25em] text-neutral-400 block border-b border-neutral-700 pb-2">
                    RINGKASAN BOOKING
                  </span>

                  <h3 className="font-serif text-xl sm:text-2xl uppercase tracking-wider mt-4">
                    Monokrom Hair Studio
                  </h3>

                  {/* Summary Details */}
                  <div className="mt-6 flex flex-col gap-4 text-xs border-y border-neutral-800 py-5">
                    {/* Location */}
                    <div className="flex flex-col gap-1">
                      <span className="text-neutral-400 text-[10px] uppercase tracking-widest">
                        Lokasi Cabang:
                      </span>
                      <span className="font-semibold text-white tracking-wide">
                        {selectedBranch === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe"}
                      </span>
                      <span className="text-[11px] text-neutral-400">
                        {selectedBranch === "cabang1"
                          ? "Jl. Raya Syeh Quro No.38, Karawang"
                          : "Jl. Pinayungan, Telukjambe Timur, Karawang"}
                      </span>
                    </div>

                    {/* Service */}
                    <div className="flex flex-col gap-1">
                      <span className="text-neutral-400 text-[10px] uppercase tracking-widest">
                        Layanan Terpilih:
                      </span>
                      <div className="flex items-center justify-between font-semibold text-white">
                        <span>{activeService.name}</span>
                        <span>{activeService.price}</span>
                      </div>
                      <span className="text-[11px] text-neutral-400">
                        Durasi estimasi: {activeService.duration}
                      </span>
                    </div>

                    {/* Date & Time */}
                    <div className="flex items-center justify-between pt-2 border-t border-neutral-800/60">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-neutral-400 text-[10px] uppercase tracking-widest">
                          Tanggal:
                        </span>
                        <span className="font-semibold text-white">
                          {selectedDate || "Belum dipilih"}
                        </span>
                      </div>
                      <div className="flex flex-col gap-0.5 text-right">
                        <span className="text-neutral-400 text-[10px] uppercase tracking-widest">
                          Waktu:
                        </span>
                        <span className="font-semibold text-white">{selectedTime} WIB</span>
                      </div>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <div className="mt-6">
                    {selectedDate && closedDates.includes(selectedDate) && (
                      <div className="mb-3 p-3 rounded-xl bg-rose-500/20 border border-rose-400 text-rose-200 text-xs font-semibold text-center">
                        Barbershop sedang TUTUP / LIBUR pada tanggal {selectedDate}. Silakan pilih tanggal lain untuk booking.
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={Boolean(selectedDate && closedDates.includes(selectedDate))}
                      className="w-full py-4 bg-white text-neutral-900 rounded-xl text-xs sm:text-sm uppercase tracking-[0.25em] font-bold hover:bg-neutral-200 active:scale-95 transition-all shadow-[4px_4px_0px_#0a0a0a] cursor-pointer text-center flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span>KONFIRMASI VIA WHATSAPP</span>
                      <span>↗</span>
                    </button>
                    <p className="text-[10px] text-neutral-400 text-center uppercase tracking-widest mt-3">
                      * Tanpa uang muka, pembayaran dilakukan langsung di tempat saat kunjungan.
                    </p>
                  </div>
                </div>

                {/* Studio Hours & Contact Info Card */}
                <div className="mt-4 p-5 bg-white border-2 border-neutral-950 rounded-xl text-xs text-neutral-700 shadow-[4px_4px_0px_#0a0a0a]">
                  <div className="flex items-center gap-2 font-semibold uppercase tracking-wider mb-2 text-neutral-900">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <span>Jam Operasional Studio</span>
                  </div>
                  <p className="text-[11px] text-neutral-500 leading-relaxed">
                    Senin – Minggu: 10:00 – 21:00 WIB
                  </p>
                  <p className="text-[11px] text-neutral-500 mt-1 leading-relaxed">
                    Untuk pertanyaan mendesak atau ubah jadwal, hubungi kami via DM Instagram atau WhatsApp cabang.
                  </p>
                </div>
              </div>
            </div>

            {/* Mobile Sticky / Floating Booking Bar */}
            <div className="lg:hidden fixed bottom-0 inset-x-0 bg-neutral-950/95 backdrop-blur-md text-white px-4 py-3 border-t border-neutral-800 z-40 flex items-center justify-between shadow-2xl">
              <div className="flex flex-col pr-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-neutral-400">
                    {selectedBranch === "cabang1" ? "Studio 1" : "Studio 2"}
                  </span>
                  <span className="text-neutral-500 text-[10px]">•</span>
                  <span className="text-[10px] font-bold text-white">{activeService.price}</span>
                </div>
                <span className="text-xs font-semibold truncate max-w-[200px] text-neutral-200">
                  {activeService.name}
                </span>
              </div>
              <button
                type="button"
                onClick={scrollToSummary}
                className="px-4 py-2 bg-white text-neutral-950 text-[11px] uppercase tracking-wider font-bold hover:bg-neutral-200 active:scale-95 transition-all flex items-center gap-1.5 flex-shrink-0 cursor-pointer shadow-[4px_4px_0px_#0a0a0a]"
              >
                <span>Ringkasan</span>
                <span>↓</span>
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* =========================================================================
          SECTION 2C: PENILAIAN CAPSTER (SINKRON KE AKUN CAPSTER & SUPER ADMIN)
      ========================================================================= */}
      <section
        id="capster-rating-section"
        className="w-full bg-[#f4f4f0] border-t-2 border-neutral-950 py-14 sm:py-20 px-4 sm:px-8"
      >
        <div className="max-w-4xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-8">
            <span className="inline-block text-[10px] sm:text-xs font-semibold uppercase tracking-[0.3em] text-neutral-500 mb-2 border-b border-neutral-300 pb-1">
              CUSTOMER FEEDBACK • CAPSTER RATING
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl md:text-4xl uppercase tracking-wider text-neutral-900 mt-2">
              Penilaian &amp; Ulasan Capster
            </h2>
            <p className="mt-2.5 text-xs sm:text-sm text-neutral-500 leading-relaxed">
              Sudah potong rambut di Monokrom? Berikan penilaian langsung untuk capster yang melayani Anda.
            </p>
          </div>

          <div className="bg-white border-2 border-neutral-950 rounded-xl p-6 sm:p-8 shadow-[4px_4px_0px_#0a0a0a]">
            {reviewSubmittedMsg && (
              <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl text-xs font-bold">
                {reviewSubmittedMsg}
              </div>
            )}

            <form onSubmit={handleSubmitCapsterReview} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Pilih Cabang Studio *
                  </label>
                  <select
                    value={reviewForm.branchId}
                    onChange={(e) =>
                      setReviewForm({
                        ...reviewForm,
                        branchId: e.target.value as "cabang1" | "cabang2",
                        capsterId: "",
                      })
                    }
                    className="w-full px-3 py-2.5 border-2 border-neutral-950 rounded-xl text-xs bg-white focus:outline-none focus:border-neutral-900"
                  >
                    <option value="cabang1">Studio 1 — Syeh Quro</option>
                    <option value="cabang2">Studio 2 — Telukjambe</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Pilih Capster yang Melayani *
                  </label>
                  <select
                    required
                    value={reviewForm.capsterId}
                    onChange={(e) => setReviewForm({ ...reviewForm, capsterId: e.target.value })}
                    className="w-full px-3 py-2.5 border-2 border-neutral-950 rounded-xl text-xs bg-white focus:outline-none focus:border-neutral-900"
                  >
                    <option value="">-- Pilih Capster --</option>
                    {registeredCapsters
                      .filter((c) => c.branchId === reviewForm.branchId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.role})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Nama Anda *
                  </label>
                  <input
                    type="text"
                    required
                    value={reviewForm.customerName}
                    onChange={(e) => setReviewForm({ ...reviewForm, customerName: e.target.value })}
                    placeholder="Contoh: Mas Krisna"
                    className="w-full px-3 py-2.5 border-2 border-neutral-950 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Layanan yang Diambil
                  </label>
                  <select
                    value={reviewForm.serviceName}
                    onChange={(e) => setReviewForm({ ...reviewForm, serviceName: e.target.value })}
                    className="w-full px-3 py-2.5 border-2 border-neutral-950 rounded-xl text-xs bg-white focus:outline-none focus:border-neutral-900"
                  >
                    {servicesList
                      .filter((s) => (s.branchId || "all") === "all" || s.branchId === selectedBranch)
                      .map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                    Rating Kepuasan *
                  </label>
                  <div className="flex items-center justify-center sm:justify-start gap-2 px-3 py-2 border-2 border-neutral-950 rounded-xl bg-white">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= Number(reviewForm.rating);
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewForm({ ...reviewForm, rating: star })}
                          aria-label={`Beri rating ${star} bintang`}
                          className="p-0.5 cursor-pointer transition-transform hover:scale-110 active:scale-95"
                        >
                          <svg
                            className={`w-6 h-6 transition-colors ${
                              active ? "text-amber-500" : "text-neutral-300 hover:text-amber-300"
                            }`}
                            viewBox="0 0 20 20"
                            fill="currentColor"
                          >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        </button>
                      );
                    })}
                  </div>
                  <span className="block text-[10px] font-semibold text-neutral-600 mt-1">
                    {reviewForm.rating}/5 —{" "}
                    {reviewForm.rating === 5
                      ? "Sangat Memuaskan"
                      : reviewForm.rating === 4
                      ? "Memuaskan"
                      : reviewForm.rating === 3
                      ? "Cukup Baik"
                      : reviewForm.rating === 2
                      ? "Kurang"
                      : "Perlu Perbaikan"}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase font-bold text-neutral-500 mb-1">
                  Komentar / Ulasan Anda *
                </label>
                <textarea
                  rows={3}
                  required
                  value={reviewForm.comment}
                  onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                  placeholder="Tuliskan pengalaman Anda tentang kerapian potongan, pelayanan, dan kenyamanan studio..."
                  className="w-full px-3 py-2.5 border-2 border-neutral-950 rounded-xl text-xs focus:outline-none focus:border-neutral-900"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-neutral-400">
                  *Penilaian otomatis masuk ke dashboard Capster terkait &amp; Super Admin.
                </span>
                <button
                  type="submit"
                  disabled={registeredCapsters.filter((c) => c.branchId === reviewForm.branchId).length === 0}
                  className="px-6 py-2.5 bg-neutral-950 hover:bg-neutral-800 text-white border-2 border-neutral-950 shadow-[3px_3px_0px_#525252] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  Kirim Penilaian
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 3: GOOGLE MAPS REVIEWS & RATINGS SECTION
      ========================================================================= */}
      <section
        id="reviews-section"
        className="w-full bg-white border-t border-neutral-200 py-16 sm:py-24 px-4 sm:px-8"
      >
        <div className="max-w-7xl mx-auto">
          {/* Section Header */}
          <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
            <span className="inline-block text-[10px] sm:text-xs font-semibold uppercase tracking-[0.3em] text-neutral-500 mb-2 border-b border-neutral-300 pb-1">
              GOOGLE REVIEWS • VERIFIED SOCIAL PROOF
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl uppercase tracking-wider text-neutral-900 mt-2">
              Ulasan Pelanggan Google Maps
            </h2>
            <p className="mt-3 text-xs sm:text-sm text-neutral-500 uppercase tracking-widest leading-relaxed">
              Transparansi ulasan autentik dari pelanggan setia di cabang Syeh Quro dan Telukjambe, Karawang.
            </p>
          </div>

          {/* Google Business Rating Summary Card */}
          <div className="w-full bg-neutral-50/80 border-2 border-neutral-950/90 rounded-xl p-6 sm:p-8 mb-10 shadow-[4px_4px_0px_#0a0a0a]">
            <div className="flex flex-col md:flex-row items-center justify-between gap-6">
              {/* Rating Left */}
              <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
                <div className="w-14 h-14 rounded-xl bg-white border-2 border-neutral-950 flex items-center justify-center shadow-[4px_4px_0px_#0a0a0a] flex-shrink-0">
                  <svg className="w-8 h-8" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center justify-center sm:justify-start gap-3">
                    <span className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
                      5.0
                    </span>
                    <div className="flex items-center gap-1">
                      {[...Array(5)].map((_, i) => (
                        <svg
                          key={i}
                          className="w-5 h-5 fill-amber-400 text-amber-400"
                          viewBox="0 0 20 20"
                        >
                          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                        </svg>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-neutral-600 mt-1">
                    Berdasarkan ulasan terverifikasi Google Maps • 100% Kepuasan Pelanggan
                  </p>
                </div>
              </div>

              {/* Action Buttons Right */}
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <a
                  href="https://maps.app.goo.gl/DkHWcr5at7KUSmh56?g_st=ic"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 bg-white hover:bg-neutral-100 text-neutral-900 text-xs font-semibold rounded-xl border-2 border-neutral-950 shadow-[4px_4px_0px_#0a0a0a] transition-all flex items-center gap-2"
                >
                  <span>Cabang Syeh Quro Maps</span>
                  <span>↗</span>
                </a>
                <a
                  href="https://maps.app.goo.gl/iy3XtNkwZYRsdbW76?g_st=ic"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 bg-white hover:bg-neutral-100 text-neutral-900 text-xs font-semibold rounded-xl border-2 border-neutral-950 shadow-[4px_4px_0px_#0a0a0a] transition-all flex items-center gap-2"
                >
                  <span>Cabang Telukjambe Maps</span>
                  <span>↗</span>
                </a>
              </div>
            </div>

            {/* Keyword Filter Chips */}
            <div className="mt-6 pt-6 border-t border-neutral-200/80 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-neutral-500 mr-1 uppercase tracking-wider">
                Topik Ulasan:
              </span>
              {REVIEW_FILTERS.map((f) => {
                const isActive = reviewFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setReviewFilter(f.id);
                      setShowAllReviews(false);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer flex items-center gap-1.5 ${
                      isActive
                        ? "bg-neutral-900 text-white border-neutral-900 shadow-[4px_4px_0px_#0a0a0a]"
                        : "bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-100"
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        isActive ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Review Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {displayedReviews.map((r) => {
              const isLiked = !!likedReviews[r.id];
              return (
                <div
                  key={r.id}
                  className="bg-white border-2 border-neutral-950/90 rounded-xl p-5 sm:p-6 shadow-[4px_4px_0px_#0a0a0a] hover:shadow-[4px_4px_0px_#0a0a0a] hover:border-neutral-300 transition-all flex flex-col justify-between group"
                >
                  <div>
                    {/* Header: Avatar, Name, Local Guide Badge, Meta */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-full ${r.avatarBg} text-white font-bold text-sm flex items-center justify-center uppercase shadow-[4px_4px_0px_#0a0a0a] flex-shrink-0`}
                        >
                          {r.avatarChar}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="font-semibold text-sm text-neutral-900 leading-snug">
                              {r.name}
                            </h4>
                            {r.isLocalGuide && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-200/90 px-1.5 py-0.2 rounded-xl">
                                <svg
                                  className="w-2.5 h-2.5 fill-amber-500"
                                  viewBox="0 0 24 24"
                                >
                                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                                </svg>
                                <span>Local Guide</span>
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-neutral-500 block mt-0.5">
                            {r.meta}
                          </span>
                        </div>
                      </div>

                      {/* Small Google 'G' watermark icon */}
                      <svg className="w-4 h-4 opacity-70 flex-shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                    </div>

                    {/* Star Rating & Timestamp */}
                    <div className="flex items-center gap-2 mt-3">
                      <div className="flex items-center gap-0.5">
                        {[...Array(r.rating)].map((_, i) => (
                          <svg
                            key={i}
                            className="w-3.5 h-3.5 fill-amber-400 text-amber-400"
                            viewBox="0 0 20 20"
                          >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        ))}
                      </div>
                      <span className="text-[11px] text-neutral-400">• {r.time}</span>
                    </div>

                    {/* Optional Service Tag */}
                    {r.service && (
                      <div className="mt-2.5 inline-flex items-center gap-1 text-[10px] text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded-xl">
                        <span className="font-semibold text-neutral-700">Layanan:</span>
                        <span>{r.service}</span>
                      </div>
                    )}

                    {/* Review Body */}
                    <p className="text-xs sm:text-sm text-neutral-700 leading-relaxed mt-2.5 font-normal">
                      &ldquo;{r.text}&rdquo;
                    </p>
                  </div>

                  {/* Card Action Bar: Suka & Bagikan (Exact Google Maps style) */}
                  <div className="flex items-center justify-between pt-3 mt-4 border-t border-neutral-100 text-[11px] text-neutral-500">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => toggleLike(r.id)}
                        className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          isLiked ? "text-blue-600 font-semibold" : "hover:text-neutral-900"
                        }`}
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill={isLiked ? "currentColor" : "none"}
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5"
                          />
                        </svg>
                        <span>{isLiked ? "Disukai (1)" : "Suka"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (navigator.share) {
                            navigator.share({
                              title: `Ulasan ${r.name} — Monokrom Hair Studio`,
                              text: r.text,
                              url: window.location.href,
                            }).catch(() => {});
                          } else {
                            navigator.clipboard.writeText(`"${r.text}" — ${r.name} di Monokrom Hair Studio`);
                            alert("Teks ulasan berhasil disalin!");
                          }
                        }}
                        className="inline-flex items-center gap-1.5 hover:text-neutral-900 transition-colors cursor-pointer"
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                          />
                        </svg>
                        <span>Bagikan</span>
                      </button>
                    </div>

                    <span className="text-[10px] text-neutral-400 uppercase tracking-wider">
                      Google Maps
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Load More Button */}
          {filteredReviews.length > 6 && (
            <div className="mt-10 text-center">
              <button
                type="button"
                onClick={() => setShowAllReviews(!showAllReviews)}
                className="px-8 py-3.5 bg-neutral-900 text-white text-xs uppercase tracking-[0.2em] font-semibold hover:bg-neutral-800 active:scale-95 transition-all rounded-xl cursor-pointer shadow-[3px_3px_0px_#0a0a0a]"
              >
                {showAllReviews
                  ? "Tampilkan Lebih Sedikit ↑"
                  : `Lihat Semua ${filteredReviews.length} Ulasan Google Maps ↓`}
              </button>
            </div>
          )}

          {/* Bottom Review Invitation */}
          <div className="mt-14 p-6 sm:p-8 bg-neutral-900 text-white text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-6 border border-neutral-900 shadow-[3px_3px_0px_#0a0a0a]">
            <div>
              <h3 className="font-serif text-lg sm:text-xl uppercase tracking-wider">
                Puas Dengan Pelayanan Kami?
              </h3>
              <p className="text-xs text-neutral-400 mt-1 max-w-xl">
                Bantu orang lain menemukan potongan rambut impian mereka dengan memberikan ulasan dan bintang 5 di Google Maps Monokrom Hair Studio.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
              <a
                href="https://maps.app.goo.gl/DkHWcr5at7KUSmh56?g_st=ic"
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3 bg-white text-neutral-900 text-xs font-bold uppercase tracking-wider hover:bg-neutral-200 transition-colors"
              >
                Tulis Ulasan Syeh Quro ↗
              </a>
              <a
                href="https://maps.app.goo.gl/iy3XtNkwZYRsdbW76?g_st=ic"
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold uppercase tracking-wider transition-colors border border-neutral-700"
              >
                Tulis Ulasan Telukjambe ↗
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          FOOTER LANDING PAGE (Modern, Elegant, Structured & Ultra-Neat)
      ========================================================================= */}
      <footer className="w-full bg-neutral-950 text-white pt-16 sm:pt-20 pb-12 px-5 sm:px-8 border-t border-neutral-800">
        <div className="max-w-7xl mx-auto">
          {/* Top Brand Banner */}
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-12 border-b border-neutral-800/80">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full overflow-hidden border border-white/20 relative shadow-[4px_4px_0px_#0a0a0a] flex-shrink-0">
                <Image
                  src="/images/monokromlogo.jpeg"
                  alt="Monokrom Hair Studio Logo"
                  fill
                  className="object-cover"
                />
              </div>
              <div>
                <span className="font-serif text-xl sm:text-2xl tracking-[0.2em] uppercase font-extrabold block text-white">
                  MONOKROM HAIR STUDIO
                </span>
                <span className="text-xs tracking-[0.25em] uppercase text-neutral-400 block font-medium mt-1">
                  Editorial Hair Artistry • Contemporary Aesthetics
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={scrollToBooking}
                className="px-6 py-2.5 bg-white text-neutral-950 text-xs uppercase tracking-widest font-bold hover:bg-neutral-200 active:scale-95 transition-all shadow-[3px_3px_0px_#0a0a0a] rounded-xl cursor-pointer flex items-center gap-1.5"
              >
                <span>BOOK JADWAL</span>
                <span>↑</span>
              </button>
            </div>
          </div>

          {/* Main 4-Column Directory Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-8 py-12">
            {/* Column 1: Studio 1 (Syeh Quro) */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-neutral-600" />
                <h4 className="font-serif text-xs uppercase tracking-[0.25em] font-bold text-neutral-300">
                  STUDIO 1 — SYEH QURO
                </h4>
              </div>
              <p className="text-xs text-neutral-400 leading-relaxed mt-1">
                Jl. Raya Syeh Quro No.38, RT.03/RW.018, Karawang, Jawa Barat
              </p>
              <div className="text-[11px] text-neutral-400 flex flex-col gap-1 mt-1">
                <span className="text-neutral-400">Fasilitas: Full AC, Free Wi-Fi, Waiting Lounge</span>
              </div>
              <a
                href="https://maps.app.goo.gl/DkHWcr5at7KUSmh56?g_st=ic"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-white hover:text-neutral-300 underline underline-offset-4 tracking-wider mt-2 transition-colors font-medium"
              >
                <span>Buka di Google Maps</span>
                <span>↗</span>
              </a>
            </div>

            {/* Column 2: Studio 2 (Telukjambe) */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-neutral-600" />
                <h4 className="font-serif text-xs uppercase tracking-[0.25em] font-bold text-neutral-300">
                  STUDIO 2 — TELUKJAMBE
                </h4>
              </div>
              <p className="text-xs text-neutral-400 leading-relaxed mt-1">
                Jl. Pinayungan, RT.02/RW.01 Telukjambe Timur, Karawang, Jawa Barat
              </p>
              <div className="text-[11px] text-neutral-400 flex flex-col gap-1 mt-1">
                <span className="text-neutral-400">Fasilitas: Full AC, Area Parkir Luas, Modern Chair</span>
              </div>
              <a
                href="https://maps.app.goo.gl/iy3XtNkwZYRsdbW76?g_st=ic"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-white hover:text-neutral-300 underline underline-offset-4 tracking-wider mt-2 transition-colors font-medium"
              >
                <span>Buka di Google Maps</span>
                <span>↗</span>
              </a>
            </div>

            {/* Column 3: Layanan Kami */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-neutral-600" />
                <h4 className="font-serif text-xs uppercase tracking-[0.25em] font-bold text-neutral-300">
                  LAYANAN POPULER
                </h4>
              </div>
              <ul className="text-xs text-neutral-400 flex flex-col gap-2 mt-1">
                <li className="flex items-center justify-between border-b border-neutral-800/60 pb-1.5">
                  <span>Signature Haircut &amp; Style</span>
                  <span className="text-neutral-300 font-semibold">Rp 70K</span>
                </li>
                <li className="flex items-center justify-between border-b border-neutral-800/60 pb-1.5">
                  <span>Beard Sculpting &amp; Trim</span>
                  <span className="text-neutral-300 font-semibold">Rp 45K</span>
                </li>
                <li className="flex items-center justify-between border-b border-neutral-800/60 pb-1.5">
                  <span>Monokrom Full Treatment</span>
                  <span className="text-neutral-300 font-semibold">Rp 110K</span>
                </li>
                <li className="flex items-center justify-between border-b border-neutral-800/60 pb-1.5">
                  <span>Editorial Hair Coloring</span>
                  <span className="text-neutral-300 font-semibold">Rp 180K+</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Hair Spa &amp; Scalp Detox</span>
                  <span className="text-neutral-300 font-semibold">Rp 65K</span>
                </li>
              </ul>
            </div>

            {/* Column 4: Tautan Cepat & Sosial Media */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-neutral-600" />
                <h4 className="font-serif text-xs uppercase tracking-[0.25em] font-bold text-neutral-300">
                  INFORMASI &amp; MEDIA
                </h4>
              </div>
              <div className="flex flex-col gap-2.5 text-xs text-neutral-400 mt-1">
                <a
                  href="https://www.instagram.com/monokromhairstudio?knvt=MWp5aDJjcDZjbDVoMw=="
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 hover:text-white transition-colors"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                  </svg>
                  <span>Instagram: @monokromhairstudio</span>
                </a>
                <a
                  href="#reviews-section"
                  className="flex items-center gap-1.5 hover:text-white transition-colors"
                >
                  <span className="text-amber-400"></span>
                  <span>Ulasan Google Maps (5.0)</span>
                </a>
                <Link
                  href="/coming-soon"
                  className="hover:text-white transition-colors underline underline-offset-4"
                >
                  Lihat Teaser Coming Soon ↗
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-neutral-300 hover:text-white font-medium transition-colors"
                >
                  <span>Portal Admin Dashboard</span>
                  
                </Link>
              </div>
            </div>
          </div>

          {/* Bottom Bar: Copyright & Location */}
          <div className="pt-8 border-t border-neutral-900 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-neutral-400 text-center md:text-left">
            <div>
              &copy; 2026 <strong className="text-white font-semibold">MONOKROM HAIR STUDIO</strong>. ALL RIGHTS RESERVED.
            </div>

            <div className="flex items-center gap-2 text-neutral-400">
              <svg className="w-3.5 h-3.5 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span>Karawang, Jawa Barat — Indonesia</span>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-neutral-400">
              <span className="hover:text-neutral-300 cursor-pointer">Privasi</span>
              <span>•</span>
              <span className="hover:text-neutral-300 cursor-pointer">Ketentuan</span>
              <span>•</span>
              <Link href="/login" className="hover:text-white transition-colors">
                Admin
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
