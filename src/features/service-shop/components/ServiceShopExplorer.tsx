"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ServiceShopMap, type Bounds } from "@/features/service-shop/components/ServiceShopMap";
import { ServiceShopRegionPicker } from "@/features/service-shop/components/ServiceShopRegionPicker";
import type { SelectedServiceRegion, ServiceRegionCategory, ServiceShop, ServiceShopSearchResponse } from "@/features/service-shop/types/service-shop.types";

const NATIONWIDE: SelectedServiceRegion = { categoryId: null, depth: 0, label: "지역 선택", rootName: null };
type SearchMode = "IDLE" | "REGION" | "NEARBY" | "BOUNDS";
type RequestState = "idle" | "loading" | "success" | "empty" | "error";

export function ServiceShopExplorer({ naverMapClientId }: { naverMapClientId: string | null }) {
  const [shops, setShops] = useState<ServiceShop[]>([]);
  const [total, setTotal] = useState(0), [page, setPage] = useState(0);
  const [region, setRegion] = useState<SelectedServiceRegion>(NATIONWIDE);
  const [detailOptions, setDetailOptions] = useState<ServiceRegionCategory[]>([]), [detailCategoryId, setDetailCategoryId] = useState<number | null>(null);
  const [mode, setMode] = useState<SearchMode>("IDLE"), [requestState, setRequestState] = useState<RequestState>("idle");
  const [selected, setSelected] = useState<number | null>(null), [error, setError] = useState<string | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null), [boundsDirty, setBoundsDirty] = useState(false), [panelOpen, setPanelOpen] = useState(true);
  const [nearbyOpen, setNearbyOpen] = useState(false), [nearbyRadius, setNearbyRadius] = useState(3);
  const requestId = useRef(0), requestController = useRef<AbortController | null>(null), locationRef = useRef<{ lat: number; lng: number } | null>(null);
  const detailRequestId = useRef(0), detailController = useRef<AbortController | null>(null);

  useEffect(() => () => { requestController.current?.abort(); detailController.current?.abort(); }, []);

  const request = useCallback(async (params: URLSearchParams, body?: object, append = false, nextMode: Exclude<SearchMode, "IDLE"> = "REGION") => {
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    const id = ++requestId.current;
    setRequestState("loading"); setError(null);
    if (!append) { setSelected(null); setShops([]); setTotal(0); setPage(0); }
    try {
      const response = await fetch(`/api/v1/service-shops${body ? "" : `?${params}`}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: controller.signal } : { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("SEARCH_FAILED");
      const data = await response.json() as ServiceShopSearchResponse;
      if (id !== requestId.current) return;
      setShops((current) => append ? [...current, ...data.items.filter((item) => !current.some((existing) => existing.serviceShopId === item.serviceShopId))] : data.items);
      setTotal(data.total); setPage(data.page); setMode(nextMode); setRequestState(data.total === 0 ? "empty" : "success");
    } catch (caught) {
      if ((caught as Error).name === "AbortError" || id !== requestId.current) return;
      setRequestState("error"); setError("정비소 정보를 불러오지 못했습니다. 다시 시도해 주세요.");
    }
  }, []);

  const loadRegion = useCallback((nextRegion: SelectedServiceRegion, detailId: number | null = null, nextPage = 1, append = false) => {
    const params = new URLSearchParams({ mode: "region", page: String(nextPage), limit: "20" });
    const categoryId = detailId ?? nextRegion.categoryId;
    if (categoryId !== null) params.set("categoryId", String(categoryId));
    return request(params, undefined, append, "REGION");
  }, [request]);

  useEffect(() => {
    detailController.current?.abort();
    const id = ++detailRequestId.current;
    if (region.depth !== 2 || region.categoryId === null) { queueMicrotask(() => setDetailOptions([])); return; }
    const controller = new AbortController(); detailController.current = controller;
    void fetch(`/api/v1/service-shops/regions?parentCategoryId=${region.categoryId}`, { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<ServiceRegionCategory[]> : Promise.reject())
      .then((options) => { if (id === detailRequestId.current) setDetailOptions(options); })
      .catch((caught) => { if ((caught as Error).name !== "AbortError" && id === detailRequestId.current) setDetailOptions([]); });
  }, [region]);

  const chooseRegion = (next: SelectedServiceRegion) => { setRegion(next); setDetailCategoryId(null); setBoundsDirty(false); setNearbyOpen(false); void loadRegion(next); };
  const chooseDetail = (categoryId: number | null) => { setDetailCategoryId(categoryId); setBoundsDirty(false); void loadRegion(region, categoryId); };
  const runNearby = (radiusKm: number) => {
    setNearbyRadius(radiusKm); setNearbyOpen(false);
    const search = (location: { lat: number; lng: number }) => { setRegion(NATIONWIDE); setDetailCategoryId(null); setBoundsDirty(false); void request(new URLSearchParams(), { mode: "nearby", ...location, radiusKm, page: 1, limit: 20 }, false, "NEARBY"); };
    if (locationRef.current) { search(locationRef.current); return; }
    if (!navigator.geolocation) { setError("이 기기에서는 위치 정보를 사용할 수 없습니다."); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => { locationRef.current = { lat: coords.latitude, lng: coords.longitude }; search(locationRef.current); }, () => setError("위치 권한 없이도 지역을 선택해 정비소를 찾을 수 있습니다."), { maximumAge: 300000, timeout: 8000 });
  };
  const searchBounds = () => { if (!bounds) return; setRegion(NATIONWIDE); setDetailCategoryId(null); const params = new URLSearchParams({ mode: "bounds", page: "1", limit: "20", ...Object.fromEntries(Object.entries(bounds).map(([key, value]) => [key, String(value)])) }); void request(params, undefined, false, "BOUNDS").then(() => setBoundsDirty(false)); };
  const loadMore = () => {
    if (requestState === "loading") return;
    if (mode === "REGION") void loadRegion(region, detailCategoryId, page + 1, true);
    else if (mode === "NEARBY" && locationRef.current) void request(new URLSearchParams(), { mode: "nearby", ...locationRef.current, radiusKm: nearbyRadius, page: page + 1, limit: 20 }, true, "NEARBY");
    else if (mode === "BOUNDS" && bounds) { const params = new URLSearchParams({ mode: "bounds", page: String(page + 1), limit: "20", ...Object.fromEntries(Object.entries(bounds).map(([key, value]) => [key, String(value)])) }); void request(params, undefined, true, "BOUNDS"); }
  };

  const controls = <div><ServiceShopRegionPicker onSelect={chooseRegion} selected={region} /><div className="relative mt-2"><button aria-expanded={nearbyOpen} className="min-h-11 w-full rounded-xl border border-border px-3 text-left text-sm font-bold" onClick={() => setNearbyOpen((value) => !value)} type="button">내 주변 정비소 · {nearbyRadius}km</button>{nearbyOpen && <div className="absolute inset-x-0 top-full z-20 mt-1 grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface p-2 shadow">{[3, 5, 10].map((radius) => <button className="min-h-11 rounded-lg border border-border text-sm" key={radius} onClick={() => runNearby(radius)} type="button">{radius}km</button>)}</div>}</div>{detailOptions.length > 0 && <div aria-label="상세 지역" className="mt-3 flex snap-x gap-2 overflow-x-auto pb-2"><button aria-pressed={detailCategoryId === null} className="min-h-11 shrink-0 rounded-full border border-border px-4 text-sm aria-pressed:border-primary aria-pressed:bg-selected-background" onClick={() => chooseDetail(null)} type="button">전체</button>{detailOptions.map((option) => <button aria-pressed={detailCategoryId === option.categoryId} className="min-h-11 shrink-0 rounded-full border border-border px-4 text-sm aria-pressed:border-primary aria-pressed:bg-selected-background" key={option.categoryId} onClick={() => chooseDetail(option.categoryId)} type="button">{option.categoryName}</button>)}</div>}</div>;

  const renderList = (idPrefix: string) => <div className="p-4"><div className="bg-surface pb-3">{controls}<p aria-live="polite" className="mt-3 text-sm text-foreground-secondary">{requestState === "loading" ? "불러오는 중입니다." : requestState === "idle" ? "지역을 선택하거나 내 주변 정비소를 찾아보세요." : `검색 결과 ${total.toLocaleString()}곳`}</p>{error && <div className="mt-2 flex items-center gap-2" role="alert"><p className="text-sm text-red-700">{error}</p>{mode !== "IDLE" && <button className="min-h-11 shrink-0 rounded-xl border border-border px-3 text-sm" onClick={() => mode === "REGION" ? void loadRegion(region, detailCategoryId) : mode === "NEARBY" ? runNearby(nearbyRadius) : searchBounds()} type="button">다시 시도</button>}</div>}</div>{requestState === "idle" && <div className="rounded-xl bg-surface-secondary px-4 py-8 text-center"><strong>정비소를 찾아보세요.</strong><p className="mt-2 text-sm text-foreground-secondary">지역을 선택하거나 내 주변 정비소를 찾아보세요.</p></div>}<ul className="space-y-2">{shops.map((shop) => <li key={shop.serviceShopId}><article aria-current={selected === shop.serviceShopId ? "true" : undefined} className={`rounded-xl border p-3 ${selected === shop.serviceShopId ? "border-primary ring-2 ring-selected-background" : "border-border"}`} id={`${idPrefix}-shop-${shop.serviceShopId}`}><button className="w-full text-left" onClick={() => setSelected(shop.serviceShopId)} type="button"><strong>{shop.shopName}</strong><span className="block text-sm leading-6 text-foreground-secondary">{shop.roadAddress ?? shop.address}</span>{shop.distanceKm != null && <span className="block text-sm font-bold text-primary">직선거리 {shop.distanceKm.toFixed(1)}km</span>}</button>{shop.services.length > 0 && <p className="mt-2 text-sm text-foreground-secondary">검증 정비: {shop.services.join(", ")}</p>}<div className="mt-2 flex flex-wrap gap-2">{shop.phone && <><a className="inline-flex min-h-11 items-center rounded-xl border border-border px-3 text-sm font-bold" href={`tel:${shop.phone}`}>전화</a><button className="min-h-11 rounded-xl border border-border px-3 text-sm" onClick={() => void navigator.clipboard?.writeText(shop.phone!)} type="button">연락처 복사</button></>}<a className="inline-flex min-h-11 items-center rounded-xl bg-primary px-3 text-sm font-bold text-white" href={`https://map.naver.com/p/search/${encodeURIComponent(`${shop.shopName} ${shop.roadAddress ?? shop.address}`)}`} rel="noopener noreferrer" target="_blank">네이버 지도에서 보기</a></div></article></li>)}</ul>{requestState === "empty" && <p className="py-8 text-center text-sm text-foreground-secondary">조건에 맞는 정비소가 없습니다.</p>}{shops.length < total && <button className="mt-3 min-h-11 w-full rounded-xl border border-border disabled:opacity-50" disabled={requestState === "loading"} onClick={loadMore} type="button">{requestState === "loading" ? "불러오는 중" : "더 보기"}</button>}</div>;

  return <section aria-label="전국 정비소 탐색" className="flex flex-col border-y border-border bg-surface lg:h-[calc(100dvh-8rem)] lg:min-h-[640px] lg:flex-row lg:overflow-hidden"><aside className={`${panelOpen ? "lg:block" : "lg:hidden"} order-2 w-full lg:order-1 lg:w-[380px] lg:shrink-0 lg:overflow-y-auto`}>{renderList("service")}</aside><div className="relative order-1 h-[clamp(240px,32dvh,280px)] w-full shrink-0 lg:order-2 lg:h-full lg:flex-1"><ServiceShopMap clientId={naverMapClientId} onBoundsDirty={(next) => { setBounds(next); setBoundsDirty(true); }} onSelect={setSelected} resizeKey={String(panelOpen)} selectedShopId={selected} shops={shops} />{boundsDirty && mode !== "IDLE" && <button className="absolute left-1/2 top-3 min-h-11 -translate-x-1/2 rounded-xl bg-surface px-4 text-sm font-bold shadow" onClick={searchBounds} type="button">현 지도에서 다시 검색</button>}<button aria-expanded={panelOpen} className="absolute right-3 top-3 hidden min-h-11 rounded-xl border border-border bg-surface px-3 lg:block" onClick={() => setPanelOpen((value) => !value)} type="button">{panelOpen ? "패널 접기" : "패널 열기"}</button></div></section>;
}
