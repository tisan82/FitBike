"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type ToastKind = "success" | "error" | "info";
type ToastValue = { show(message: string, kind?: ToastKind): void };
const ToastContext = createContext<ToastValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: ToastKind } | null>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string, kind: ToastKind = "info") => {
    if (timer.current) clearTimeout(timer.current);
    setClosing(false);
    setToast({ message, kind });
    timer.current = setTimeout(() => { setClosing(true); timer.current = setTimeout(() => { setToast(null); setClosing(false); }, 200); }, 1800);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <ToastContext.Provider value={{ show }}>{children}{toast && <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[120] flex justify-center px-4" role="status"><div className={`rounded-xl px-6 py-3 text-sm font-medium shadow-lg ${closing ? "fitbike-toast-out" : "fitbike-toast-in"} ${toast.kind === "error" ? "bg-red-100 text-red-800" : toast.kind === "success" ? "bg-[#F1F2F4] text-[#4B5563]" : "bg-surface-secondary text-foreground"}`}>{toast.message}</div></div>}</ToastContext.Provider>;
}

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error("ToastProvider is required");
  return value;
}
