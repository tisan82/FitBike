"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SelectedServiceRegion, ServiceRegionCategory } from "@/features/service-shop/types/service-shop.types";

const STORAGE_KEY = "fitbike.recent-service-regions.v1";
type RecentRegion = SelectedServiceRegion & { selectedAt: number };

async function loadOptions(parentCategoryId: number | undefined, signal: AbortSignal) {
  const query = parentCategoryId ? `?parentCategoryId=${parentCategoryId}` : "";
  const response = await fetch(`/api/v1/service-shops/regions${query}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error("REGIONS_UNAVAILABLE");
  return response.json() as Promise<ServiceRegionCategory[]>;
}

export function ServiceShopRegionPicker({ selected, onSelect }: { selected: SelectedServiceRegion; onSelect(region: SelectedServiceRegion): void }) {
  const [mounted, setMounted] = useState(false), [open, setOpen] = useState(false);
  const [roots, setRoots] = useState<ServiceRegionCategory[]>([]), [children, setChildren] = useState<ServiceRegionCategory[]>([]);
  const [activeRoot, setActiveRoot] = useState<ServiceRegionCategory | null>(null), [recent, setRecent] = useState<RecentRegion[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const trigger = useRef<HTMLButtonElement>(null), requestId = useRef(0), controller = useRef<AbortController | null>(null);

  useEffect(() => { queueMicrotask(() => { setMounted(true); try { const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as RecentRegion[]; setRecent(Array.isArray(value) ? value.filter((item) => Number.isInteger(item.categoryId) && typeof item.label === "string").slice(0, 5) : []); } catch { setRecent([]); } }); }, []);
  useEffect(() => { if (!open) return; const overflow = document.body.style.overflow, triggerNode = trigger.current; document.body.style.overflow = "hidden"; const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); }; document.addEventListener("keydown", escape); return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", escape); triggerNode?.focus(); controller.current?.abort(); }; }, [open]);
  useEffect(() => () => controller.current?.abort(), []);

  const persist = (items: RecentRegion[]) => { setRecent(items); try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* Optional enhancement. */ } };
  const confirm = (region: SelectedServiceRegion) => { if (region.categoryId !== null) persist([{ ...region, selectedAt: (recent[0]?.selectedAt ?? 0) + 1 }, ...recent.filter((item) => item.categoryId !== region.categoryId)].slice(0, 5)); onSelect(region); setOpen(false); };
  const fetchChildren = async (root: ServiceRegionCategory) => {
    controller.current?.abort(); const current = ++requestId.current, nextController = new AbortController(); controller.current = nextController; setActiveRoot(root); setChildren([]); setState("loading");
    try { const next = await loadOptions(root.categoryId, nextController.signal); if (current === requestId.current) { setChildren(next); setState("idle"); } } catch (caught) { if ((caught as Error).name !== "AbortError" && current === requestId.current) setState("error"); }
  };
  const show = async () => {
    setOpen(true); controller.current?.abort(); const current = ++requestId.current, nextController = new AbortController(); controller.current = nextController; setState("loading");
    try { const next = await loadOptions(undefined, nextController.signal); if (current !== requestId.current) return; setRoots(next); const preferred = next.find((item) => item.categoryId === (selected.depth === 1 ? selected.categoryId : undefined)) ?? next[0] ?? null; if (preferred) await fetchChildren(preferred); else setState("idle"); } catch (caught) { if ((caught as Error).name !== "AbortError" && current === requestId.current) setState("error"); }
  };

  const dialog = open && mounted ? createPortal(<div aria-modal="true" className="fixed inset-0 z-[100] bg-black/40 lg:flex lg:items-center lg:justify-center" role="dialog"><div className="flex h-[100dvh] w-full flex-col bg-surface pb-[env(safe-area-inset-bottom)] lg:h-[min(720px,90dvh)] lg:max-w-2xl lg:rounded-2xl">
    <header className="flex items-center justify-between border-b border-border px-4 py-2"><h2 className="text-lg font-bold">지역 선택</h2><button aria-label="지역 선택 닫기" className="min-h-11 min-w-11 rounded-xl border border-border" onClick={() => setOpen(false)} type="button">×</button></header>
    {recent.length > 0 && <section className="border-b border-border p-4"><div className="flex items-center justify-between"><h3 className="text-sm font-bold">최근 선택 지역</h3><button className="min-h-11 px-2 text-sm text-foreground-secondary" onClick={() => persist([])} type="button">전체 삭제</button></div><div className="flex gap-2 overflow-x-auto">{recent.map((item) => <span className="inline-flex shrink-0 items-center rounded-full border border-border" key={item.categoryId}><button className="min-h-11 px-3 text-sm" onClick={() => confirm(item)} type="button">{item.label}</button><button aria-label={`${item.label} 최근 지역 삭제`} className="min-h-11 px-3" onClick={() => persist(recent.filter((entry) => entry.categoryId !== item.categoryId))} type="button">×</button></span>)}</div></section>}
    <button className="mx-4 my-3 min-h-11 rounded-xl border border-border px-3 text-left font-bold" onClick={() => confirm({ categoryId: null, depth: 0, label: "전국 전체", rootName: null })} type="button">전국 전체</button>
    {state === "error" && <div className="mx-4 flex items-center justify-between gap-2 text-sm text-red-700" role="alert"><span>지역 정보를 불러오지 못했습니다.</span><button className="min-h-11 rounded-xl border border-border px-3" onClick={() => void show()} type="button">다시 시도</button></div>}
    <div className="grid min-h-0 flex-1 grid-cols-[7rem_1fr] border-t border-border"><div className="overflow-y-auto border-r border-border">{roots.map((root) => <button aria-pressed={activeRoot?.categoryId === root.categoryId} className={`min-h-12 w-full px-3 text-left text-sm ${activeRoot?.categoryId === root.categoryId ? "bg-selected-background font-bold text-primary" : ""}`} key={root.categoryId} onClick={() => void fetchChildren(root)} type="button">{root.categoryName}</button>)}</div><div className="overflow-y-auto p-3">{state === "loading" && <p className="py-4 text-center text-sm text-foreground-secondary">지역을 불러오는 중입니다.</p>}{activeRoot && state !== "loading" && <button className="min-h-11 w-full rounded-xl border border-primary px-3 text-left font-bold text-primary" onClick={() => confirm({ categoryId: activeRoot.categoryId, depth: 1, label: `${activeRoot.categoryName} 전체`, rootName: activeRoot.categoryName })} type="button">{activeRoot.categoryName} 전체</button>}<div className="mt-2 grid gap-2">{children.map((child) => <button className="min-h-11 rounded-xl border border-border px-3 text-left text-sm" key={child.categoryId} onClick={() => confirm({ categoryId: child.categoryId, depth: 2, label: `${activeRoot?.categoryName} · ${child.categoryName}`, rootName: activeRoot?.categoryName ?? null })} type="button"><span>{child.categoryName}</span><span className="ml-2 text-foreground-secondary">{child.shopCount.toLocaleString()}곳</span></button>)}</div></div></div>
    <footer className="border-t border-border p-3"><button className="min-h-11 w-full rounded-xl border border-border font-bold" onClick={() => setOpen(false)} type="button">취소</button></footer>
  </div></div>, document.body) : null;

  return <><button aria-expanded={open} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-border bg-surface px-3 text-left text-sm font-bold" onClick={() => void show()} ref={trigger} type="button"><span>{selected.label}</span><span aria-hidden="true">⌄</span></button>{dialog}</>;
}
