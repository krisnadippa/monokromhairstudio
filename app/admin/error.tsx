"use client";

import { useEffect, useState } from "react";
import { classifyClientError, generateDiagId, reportClientDiagnostic } from "@/lib/diagnostics";

export default function AdminErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [errorId] = useState(() => generateDiagId("ERR"));
  const [copied, setCopied] = useState(false);

  const errorCode = classifyClientError({
    message: error?.message,
    name: error?.name,
    isRenderError: true,
  });

  useEffect(() => {
    reportClientDiagnostic({
      errorId,
      errorCode,
      message: error?.message || "Halaman admin gagal dirender.",
      stackTrace: error?.stack || "",
      route: "/admin",
    });
  }, [error, errorCode, errorId]);

  const handleCopy = () => {
    const text = `Monokrom Error Report\nID: ${errorId}\nKode: ${errorCode}\nWaktu: ${new Date().toISOString()}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }).catch(() => {});
  };

  return (
    <div className="min-h-screen bg-[#f4f4f0] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-xl border-2 border-neutral-950 shadow-[4px_4px_0px_#0a0a0a] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <span className="px-2.5 py-1 bg-rose-100 text-rose-800 border border-rose-300 rounded-xl text-[10px] font-mono font-bold">
            {errorCode}
          </span>
          <span className="text-[10px] font-mono text-neutral-500">{errorId}</span>
        </div>
        <h2 className="font-serif text-lg font-bold text-neutral-950">
          Halaman Tidak Dapat Dimuat
        </h2>
        <p className="text-xs text-neutral-600 leading-relaxed">
          Terjadi kendala saat menampilkan halaman studio. Laporan teknis telah dikirim otomatis ke Super Admin untuk pemeriksaan.
        </p>
        <div className="grid grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="py-2.5 px-3 bg-neutral-950 hover:bg-neutral-800 text-white rounded-xl border-2 border-neutral-950 text-xs font-bold cursor-pointer"
          >
            Coba Muat Ulang
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-900 rounded-xl border-2 border-neutral-950 text-xs font-bold cursor-pointer"
          >
            {copied ? "Laporan Disalin" : "Salin Laporan"}
          </button>
        </div>
      </div>
    </div>
  );
}
