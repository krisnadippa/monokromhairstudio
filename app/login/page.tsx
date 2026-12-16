"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error" | "info" | null;
    text: string;
  }>({ type: null, text: "" });

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.ok && data?.user) {
          window.location.replace("/admin");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setStatusMessage({ type: null, text: "" });

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: email.trim(),
          password: password.trim(),
        }),
      });
      const data = await res.json();
      setIsLoading(false);

      if (!res.ok || !data.ok) {
        setStatusMessage({
          type: "error",
          text: data.error || "Username atau password salah.",
        });
        return;
      }

      localStorage.setItem("monokrom_admin_user", JSON.stringify(data.user));
      setStatusMessage({
        type: "success",
        text: "Login Success",
      });
      setTimeout(() => {
        window.location.assign("/admin");
      }, 250);
    } catch {
      setIsLoading(false);
      setStatusMessage({
        type: "error",
        text: "Terjadi kesalahan. Silakan coba lagi.",
      });
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-white selection:bg-neutral-900 selection:text-white">
      {/* =========================================================================
          LEFT SIDE: EDITORIAL IMAGE & BRAND HERO (Visible on Desktop/Tablet)
      ========================================================================= */}
      <div className="hidden lg:relative lg:flex lg:w-1/2 xl:w-7/12 h-screen overflow-hidden bg-neutral-950 flex-col justify-between p-10 xl:p-14 text-white select-none">
        {/* Background Editorial Image with Luxury Monochrome Styling */}
        <Image
          src="/images/gmb1.png"
          alt="Monokrom Hair Studio Editorial Workspace"
          fill
          priority
          sizes="(min-width: 1024px) 60vw, 100vw"
          className="object-cover grayscale brightness-75 contrast-125 scale-[1.02] transition-transform duration-1000 ease-out"
        />

        {/* Sophisticated Dark Vignette Gradient Overlays */}
        <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/40 to-neutral-950/70 z-10" />
        <div className="absolute inset-0 bg-neutral-950/20 backdrop-blur-[0.5px] z-10" />

        {/* Top Header Over Image */}
        <div className="relative z-20 flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-3 group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full overflow-hidden border border-white/30 relative flex-shrink-0 shadow-lg">
              <Image
                src="/images/monokromlogo.jpeg"
                alt="Monokrom Logo"
                fill
                className="object-cover"
              />
            </div>
            <div>
              <span className="font-serif text-sm tracking-[0.25em] uppercase font-bold block text-white group-hover:text-neutral-200 transition-colors">
                MONOKROM
              </span>
              <span className="text-[10px] tracking-[0.2em] uppercase text-neutral-400 block font-light">
                HAIR STUDIO
              </span>
            </div>
          </Link>

          {/* System Status Pill */}
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 backdrop-blur-md rounded-full border border-white/20 text-[11px] uppercase tracking-wider text-neutral-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Admin Portal v2.0</span>
          </div>
        </div>

        {/* Center Quote / Artistry */}
        <div className="relative z-20 my-auto max-w-xl">
          <span className="text-[10px] uppercase tracking-[0.35em] text-neutral-400 font-semibold block mb-3 border-l-2 border-white pl-3">
            MANAGEMENT SUITE
          </span>
          <h2 className="font-serif text-3xl xl:text-4xl uppercase tracking-wider leading-tight text-white">
            Editorial Hair Artistry &amp; Contemporary Control
          </h2>
          <p className="mt-4 text-xs xl:text-sm text-neutral-300 leading-relaxed font-light">
            Sistem manajemen terintegrasi untuk kontrol reservasi pelanggan, pengaturan jadwal slot barber, serta pemantauan analitik dua cabang studio Karawang.
          </p>
        </div>

        {/* Bottom Metadata & Branch Indicators */}
        <div className="relative z-20 pt-6 border-t border-white/20 flex items-center justify-between text-xs text-neutral-400">
          <div className="flex items-center gap-4">
            <span className="uppercase tracking-widest text-[11px] text-white font-medium">
              Cabang Aktif:
            </span>
            <span className="text-[11px] text-neutral-300">1. Syeh Quro</span>
            <span className="text-neutral-500">•</span>
            <span className="text-[11px] text-neutral-300">2. Telukjambe</span>
          </div>
          <span className="text-[11px] tracking-wider text-neutral-400">
            Karawang, Jawa Barat
          </span>
        </div>
      </div>

      {/* =========================================================================
          RIGHT SIDE: CLEAN MINIMALIST LOGIN FORM (Optimized & Fitted for Mobile)
      ========================================================================= */}
      <div className="w-full lg:w-1/2 xl:w-5/12 min-h-screen flex flex-col justify-between px-5 py-6 sm:px-10 sm:py-10 lg:p-14 xl:p-16 bg-white overflow-y-auto">
        {/* Top Bar Navigation */}
        <div className="flex items-center justify-between mb-4 sm:mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs uppercase tracking-widest text-neutral-500 hover:text-neutral-900 transition-colors font-semibold group"
          >
            <span className="group-hover:-translate-x-1 transition-transform">←</span>
            <span>Kembali ke Website</span>
          </Link>

          <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] text-neutral-400">
            <svg
              className="w-3.5 h-3.5 text-neutral-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
            <span className="inline">Aman &amp; Terenkripsi</span>
          </span>
        </div>

        {/* Center Main Form */}
        <div className="max-w-md w-full mx-auto my-auto py-2 sm:py-4">
          {/* Mobile Logo Brand (Centered & Prominent at the top on small screens) */}
          <div className="lg:hidden flex flex-col items-center justify-center text-center mb-6">
            <div className="w-16 h-16 rounded-full overflow-hidden border border-neutral-300 relative shadow-sm mb-3">
              <Image
                src="/images/monokromlogo.jpeg"
                alt="Monokrom Hair Studio Logo"
                fill
                className="object-cover"
                priority
              />
            </div>
            <span className="font-serif text-base tracking-[0.22em] uppercase font-bold text-neutral-900">
              MONOKROM
            </span>
            <span className="text-[10px] tracking-[0.25em] uppercase text-neutral-500 font-light mt-0.5">
              HAIR STUDIO
            </span>
          </div>

          {/* Form Header */}
          <div className="text-center lg:text-left mb-5 sm:mb-6">
            <span className="text-[10px] uppercase tracking-[0.3em] font-semibold text-neutral-400 block mb-1.5">
              PORTAL ADMINISTRATOR
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl uppercase tracking-wider text-neutral-900">
              Masuk Dashboard
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-neutral-500 leading-relaxed">
              Masukkan akun Anda untuk mengelola reservasi dan jadwal studio.
            </p>
          </div>


          {/* Feedback Status Alert */}
          {statusMessage.type && (
            <div
              className={`mb-4 sm:mb-5 p-3 text-xs border rounded-xl flex items-start gap-2.5 ${
                statusMessage.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                  : statusMessage.type === "error"
                  ? "bg-rose-50 text-rose-800 border-rose-300"
                  : "bg-neutral-100 text-neutral-800 border-neutral-300"
              }`}
            >
              <span className="font-bold flex-shrink-0 mt-0.5">
                [{statusMessage.type === "success" ? "Sukses" : statusMessage.type === "error" ? "Peringatan" : "Info"}]
              </span>
              <span className="leading-relaxed">{statusMessage.text}</span>
            </div>
          )}

          {/* Login Form Fields */}
          <form onSubmit={handleLogin} className="space-y-4 sm:space-y-5">
            {/* Email Field */}
            <div>
              <label
                htmlFor="email"
                className="block text-[11px] uppercase tracking-widest font-semibold text-neutral-700 mb-1.5"
              >
                Alamat Email Admin *
              </label>
              <div className="relative">
                <input
                  id="email"
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Masukkan username atau email"
                  required
                  className="w-full px-3.5 py-3 sm:py-3.5 bg-neutral-50/70 border border-neutral-300 text-xs sm:text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 focus:bg-white rounded-xl transition-all"
                />
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.75}
                      d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.206"
                    />
                  </svg>
                </div>
              </div>
            </div>

            {/* Password Field */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-[11px] uppercase tracking-widest font-semibold text-neutral-700"
                >
                  Kata Sandi *
                </label>
                <button
                  type="button"
                  onClick={() =>
                    alert("Silakan hubungi Super Admin Monokrom Studio untuk mereset kata sandi Anda.")
                  }
                  className="text-[11px] text-neutral-500 hover:text-neutral-900 underline transition-colors cursor-pointer"
                >
                  Lupa Sandi?
                </button>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  className="w-full px-3.5 py-3 sm:py-3.5 bg-neutral-50/70 border border-neutral-300 text-xs sm:text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 focus:bg-white rounded-xl transition-all pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-800 transition-colors cursor-pointer p-1"
                >
                  {showPassword ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.75}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"
                      />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.75}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.75}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Remember Me Checkbox */}
            <div className="flex items-center justify-between pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 accent-neutral-900 rounded-xl cursor-pointer"
                />
                <span className="text-xs text-neutral-600">Ingat sesi saya</span>
              </label>

              <span className="text-[10px] sm:text-[11px] text-neutral-400">2FA Aktif</span>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-3 sm:mt-4 py-3.5 sm:py-4 bg-neutral-900 text-white text-xs uppercase tracking-[0.22em] font-bold hover:bg-neutral-800 active:scale-[0.99] transition-all shadow-md cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-75 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <svg
                    className="w-4 h-4 animate-spin text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v8H4z"
                    />
                  </svg>
                  <span>MEMVERIFIKASI...</span>
                </>
              ) : (
                <>
                  <span>MASUK DASHBOARD</span>
                  <span>→</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
