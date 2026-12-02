"use client";

import { useEffect, useState } from "react";
import type { SelectedServiceRegion, ServiceRegionCategory } from "@/features/service-shop/types/service-shop.types";

const STORAGE_KEY = "fitbike.recent-service-regions.v1";
type RecentRegion = SelectedServiceRegion & { selectedAt: number };

async function loadOptions(parentCategoryId?: number) {
  const query = parentCategoryId ? `?parentCategoryId=${parentCategoryId}` : "";
  const response = await fetch(`/api/v1/service-shops/regions${query}`, { cache: "no-store" });
  if (!response.ok) throw new Error("REGIONS_UNAVAILABLE");
  return response.json() as Promise<ServiceRegionCategory[]>;
}

export function ServiceShopRegionPicker({ selected, onSelect }: { selected: SelectedServiceRegion; onSelect(region: SelectedServiceRegion): void }) {
  const [open, setOpen] = useState(false);
  const [roots, setRoots] = useState<ServiceRegionCategory[]>([]);
  const [children, setChildren] = useState<ServiceRegionCategory[]>([]);
  const [activeRoot, setActiveRoot] = useState<ServiceRegionCategory | null>(null);
  const [recent, setRecent] = useState<RecentRegion[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as RecentRegion[];
        setRecent(Array.isArray(value) ? value.filter((item) => Number.isInteger(item.categoryId) && typeof item.label === "string").slice(0, 5) : []);
      } catch { setRecent([]); }
    });
  }, []);

  const persist = (items: RecentRegion[]) => {
    setRecent(items);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* Storage is optional. */ }
  };
  const confirm = (region: SelectedServiceRegion) => {
    if (region.categoryId !== null) persist([{ ...region, selectedAt: Date.now() }, ...recent.filter((item) => item.categoryId !== region.categoryId)].slice(0, 5));
    onSelect(region);
    setOpen(false);
  };
  const show = async () => {
    setOpen(true);
    setError(false);
    try {
      const next = await loadOptions();
      setRoots(next);
      const preferred = next.find((item) => item.categoryId === (selected.depth === 1 ? selected.categoryId : undefined)) ?? next[0] ?? null;
      setActiveRoot(preferred);
      setChildren(preferred ? await loadOptions(preferred.categoryId) : []);
    } catch { setError(true); }
  };
  const chooseRoot = async (root: ServiceRegionCategory) => {
    setActiveRoot(root);
    setError(false);
    try { setChildren(await loadOptions(root.categoryId)); } catch { setChildren([]); setError(true); }
  };

  return <div>
    <button aria-expanded={open} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-border bg-surface px-3 text-left text-sm font-bold" onClick={() => void show()} type="button"><span>{selected.label}</span><span aria-hidden="true">⌄</span></button>
    {recent.length > 0 && <div className="mt-2"><div className="flex items-center justify-between"><p className="text-sm font-bold">최근 선택 지역</p><button className="min-h-11 px-2 text-sm text-foreground-secondary" onClick={() => persist([])} type="button">전체 삭제</button></div><div className="flex gap-2 overflow-x-auto pb-1">{recent.map((item) => <span className="inline-flex shrink-0 items-center rounded-full border border-border" key={item.categoryId}><button className="min-h-11 px-3 text-sm" onClick={() => onSelect(item)} type="button">{item.label}</button><button aria-label={`${item.label} 최근 지역 삭제`} className="min-h-11 px-3" onClick={() => persist(recent.filter((entry) => entry.categoryId !== item.categoryId))} type="button">×</button></span>)}</div></div>}
    {open && <div aria-modal="true" className="fixed inset-0 z-50 flex items-end bg-black/40 lg:items-center lg:justify-center" role="dialog"><div className="flex max-h-[100dvh] min-h-[70dvh] w-full flex-col bg-surface pb-[env(safe-area-inset-bottom)] lg:max-h-[720px] lg:min-h-[520px] lg:max-w-2xl lg:rounded-2xl">
      <header className="flex items-center justify-between border-b border-border p-4"><h2 className="text-lg font-bold">지역 선택</h2><button aria-label="지역 선택 닫기" className="min-h-11 min-w-11 rounded-xl border border-border" onClick={() => setOpen(false)} type="button">×</button></header>
      <button className="m-4 min-h-11 rounded-xl border border-border text-left font-bold" onClick={() => confirm({ categoryId: null, depth: 0, label: "전국 전체", rootName: null })} type="button">전국 전체</button>
      {error && <p className="px-4 text-sm text-red-700" role="alert">지역 정보를 불러오지 못했습니다.</p>}
      <div className="grid min-h-0 flex-1 grid-cols-[7rem_1fr] border-t border-border"><div className="overflow-y-auto border-r border-border">{roots.map((root) => <button aria-pressed={activeRoot?.categoryId === root.categoryId} className={`min-h-12 w-full px-3 text-left text-sm ${activeRoot?.categoryId === root.categoryId ? "bg-selected-background font-bold text-primary" : ""}`} key={root.categoryId} onClick={() => void chooseRoot(root)} type="button">{root.categoryName}</button>)}</div><div className="overflow-y-auto p-3">{activeRoot && <button className="min-h-11 w-full rounded-xl border border-primary px-3 text-left font-bold text-primary" onClick={() => confirm({ categoryId: activeRoot.categoryId, depth: 1, label: `${activeRoot.categoryName} 전체`, rootName: activeRoot.categoryName })} type="button">{activeRoot.categoryName} 전체</button>}<div className="mt-2 grid gap-2">{children.map((child) => <button className="min-h-11 rounded-xl border border-border px-3 text-left text-sm" key={child.categoryId} onClick={() => confirm({ categoryId: child.categoryId, depth: 2, label: `${activeRoot?.categoryName} · ${child.categoryName}`, rootName: activeRoot?.categoryName ?? null })} type="button"><span>{child.categoryName}</span><span className="ml-2 text-foreground-secondary">{child.shopCount.toLocaleString()}곳</span></button>)}</div></div></div>
    </div></div>}
  </div>;
}
