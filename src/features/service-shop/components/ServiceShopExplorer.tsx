"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { ServiceShopMap, type Bounds, type MapFocus } from "@/features/service-shop/components/ServiceShopMap";
import { ServiceShopErrorBoundary } from "@/features/service-shop/components/ServiceShopErrorBoundary";
import { ServiceShopRegionPicker } from "@/features/service-shop/components/ServiceShopRegionPicker";
import { getCachedServiceRegionCategoryCounts, loadChildServiceRegionCategories, preloadServiceRegionCategories, subscribeServiceRegionCategoryCounts } from "@/features/service-shop/services/service-region-category.client";
import type { SelectedServiceRegion, ServiceRegionCategory, ServiceShop, ServiceShopSearchResponse } from "@/features/service-shop/types/service-shop.types";

const NATIONWIDE: SelectedServiceRegion = { categoryId: null, depth: 0, label: "지역 선택", rootName: null };
const LOCATION_MAX_AGE_MS = 5 * 60 * 1000;
const currentTimeMs = () => Date.now();
type SearchMode = "IDLE" | "REGION" | "NEARBY" | "BOUNDS";
type RequestState = "idle" | "loading" | "success" | "empty" | "error";
type SearchCondition =
  | { mode: "REGION"; categoryId: number | null }
  | { mode: "NEARBY"; lat: number; lng: number; radiusKm: number }
  | { mode: "BOUNDS"; bounds: Bounds };
type Attempt = { condition: SearchCondition; page: number; append: boolean };

function CopyIcon() { return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><rect height="13" rx="2" stroke="currentColor" strokeWidth="2" width="13" x="8" y="8"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke="currentColor" strokeWidth="2"/></svg>; }
function ChevronRightIcon() { return <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20"><path d="m9 18 6-6-6-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"/></svg>; }
function MapPinIcon() { return <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16"><path d="M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="9" r="2.2" stroke="currentColor" strokeWidth="1.8"/></svg>; }
function PhoneIcon() { return <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16"><path d="M6.6 3.5 9.4 3l1.8 4.4-1.8 1.5a14 14 0 0 0 5.7 5.7l1.5-1.8 4.4 1.8-.5 2.8c-.2 1.1-1.2 1.9-2.3 1.8C10.9 18.5 5.5 13.1 4.8 5.8c-.1-1.1.7-2.1 1.8-2.3Z" stroke="currentColor" strokeWidth="1.7"/></svg>; }

const ServiceShopCard = memo(function ServiceShopCard({ shop, selected, onSelect }: { shop: ServiceShop; selected: boolean; onSelect(id: number): void }) {
  const { show } = useToast();
  const phone = typeof shop.phone === "string" ? shop.phone.trim() : "";
  const copyPhone = async () => {
    if (!phone) return;
    try {
      if (!navigator.clipboard) throw new Error("CLIPBOARD_UNAVAILABLE");
      await navigator.clipboard.writeText(phone);
      show("복사 완료", "success");
    } catch { show("복사하지 못했습니다. 다시 시도해 주세요.", "error"); }
  };
  return <article aria-current={selected ? "true" : undefined} className={`flex items-center gap-1 rounded-xl border p-3 ${selected ? "border-primary ring-2 ring-selected-background" : "border-border"}`} id={`service-shop-${shop.serviceShopId}`}>
    <div className="min-w-0 flex-1"><button className="w-full text-left" onClick={() => onSelect(shop.serviceShopId)} type="button"><strong>{shop.shopName}</strong><span className="mt-1 flex items-start gap-1 text-sm leading-6 text-foreground-secondary"><span className="shrink-0 text-[#A1A1AA]"><MapPinIcon /></span><span>{shop.roadAddress ?? shop.address}</span></span></button>
      {phone && <div className="flex items-center gap-1 text-sm font-bold text-foreground"><span className="shrink-0 text-[#A1A1AA]"><PhoneIcon /></span><span>{phone}</span><button aria-label={`${shop.shopName} 연락처 복사`} className="flex min-h-11 min-w-11 items-center justify-center text-foreground-secondary" onClick={(event) => { event.stopPropagation(); void copyPhone(); }} type="button"><CopyIcon /></button></div>}
      {shop.services.length > 0 && <p className="text-sm text-foreground-secondary">검증 정비: {shop.services.join(", ")}</p>}
    </div>
    <a aria-label={`${shop.shopName} 네이버 지도에서 보기`} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-foreground-secondary" href={`https://map.naver.com/p/search/${encodeURIComponent(`${shop.shopName} ${shop.roadAddress ?? shop.address}`)}`} rel="noopener noreferrer" target="_blank"><ChevronRightIcon /></a>
  </article>;
});

export function ServiceShopExplorer({ naverMapClientId }: { naverMapClientId: string | null }) {
  const [shops, setShops] = useState<ServiceShop[]>([]), [total, setTotal] = useState(0), [page, setPage] = useState(0), [hasMore, setHasMore] = useState(false);
  const [region, setRegion] = useState<SelectedServiceRegion>(NATIONWIDE), [detailOptions, setDetailOptions] = useState<ServiceRegionCategory[]>([]), [detailCategoryId, setDetailCategoryId] = useState<number | null>(null);
  const [regionCounts, setRegionCounts] = useState<ReadonlyMap<number, number> | null>(() => getCachedServiceRegionCategoryCounts());
  const [mode, setMode] = useState<SearchMode>("IDLE"), [requestState, setRequestState] = useState<RequestState>("idle"), [selected, setSelected] = useState<number | null>(null), [error, setError] = useState<string | null>(null);
  const [viewportBounds, setViewportBounds] = useState<Bounds | null>(null), [boundsDirty, setBoundsDirty] = useState(false), [panelOpen, setPanelOpen] = useState(true), [nearbyOpen, setNearbyOpen] = useState(false), [nearbyRadius, setNearbyRadius] = useState(3), [mapFocus, setMapFocus] = useState<MapFocus>({ mode: "IDLE" }), [focusRevision, setFocusRevision] = useState(0);
  const requestId = useRef(0), requestController = useRef<AbortController | null>(null), inFlightKey = useRef<string | null>(null), confirmedCondition = useRef<SearchCondition | null>(null), retryAttempt = useRef<Attempt | null>(null);
  const locationRef = useRef<{ lat: number; lng: number; recordedAt: number } | null>(null), locationActionId = useRef(0);
  const detailRequestId = useRef(0), detailController = useRef<AbortController | null>(null);

  useEffect(() => () => { requestController.current?.abort(); detailController.current?.abort(); locationActionId.current += 1; }, []);
  useEffect(() => { void preloadServiceRegionCategories().catch(() => { /* Picker owns the scoped retry UI. */ }); }, []);
  useEffect(() => subscribeServiceRegionCategoryCounts(() => setRegionCounts(getCachedServiceRegionCategoryCounts())), []);

  const execute = useCallback(async (condition: SearchCondition, targetPage = 1, append = false) => {
    const key = JSON.stringify({ condition, targetPage, append });
    if (inFlightKey.current === key) return;
    requestController.current?.abort();
    const controller = new AbortController(), id = ++requestId.current;
    requestController.current = controller; inFlightKey.current = key; confirmedCondition.current = condition; retryAttempt.current = { condition, page: targetPage, append };
    setMode(condition.mode); setRequestState("loading"); setError(null);
    if (!append) { setSelected(null); setShops([]); setTotal(0); setPage(0); setHasMore(false); }
    const params = new URLSearchParams({ mode: condition.mode.toLowerCase(), page: String(targetPage), limit: "20" });
    let body: object | undefined;
    if (condition.mode === "REGION" && condition.categoryId !== null) params.set("categoryId", String(condition.categoryId));
    if (condition.mode === "BOUNDS") Object.entries(condition.bounds).forEach(([key, value]) => params.set(key, String(value)));
    if (condition.mode === "NEARBY") body = { mode: "nearby", lat: condition.lat, lng: condition.lng, radiusKm: condition.radiusKm, page: targetPage, limit: 20 };
    try {
      const response = await fetch(`/api/v1/service-shops${body ? "" : `?${params}`}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: controller.signal } : { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("SEARCH_FAILED");
      const data = await response.json() as ServiceShopSearchResponse;
      if (id !== requestId.current) return;
      setShops((current) => append ? [...current, ...data.items.filter((item) => !current.some((existing) => existing.serviceShopId === item.serviceShopId))] : data.items);
      setTotal(data.total); setPage(data.page); setHasMore(data.hasMore); setRequestState(data.total === 0 ? "empty" : "success");
      if (!append) { setMapFocus(condition.mode === "NEARBY" ? condition : { mode: condition.mode }); setFocusRevision((value) => value + 1); }
    } catch (caught) {
      if ((caught as Error).name === "AbortError" || id !== requestId.current) return;
      setRequestState("error"); setError("정비소 정보를 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally { if (id === requestId.current) inFlightKey.current = null; }
  }, []);

  useEffect(() => {
    detailController.current?.abort(); const id = ++detailRequestId.current;
    if (region.depth !== 2 || region.categoryId === null) { queueMicrotask(() => setDetailOptions([])); return; }
    void loadChildServiceRegionCategories(region.categoryId).then((options) => { if (id === detailRequestId.current) setDetailOptions(options); }).catch(() => { if (id === detailRequestId.current) setDetailOptions([]); });
  }, [region]);

  const invalidateLocation = () => { locationActionId.current += 1; };
  const chooseRegion = (next: SelectedServiceRegion) => { invalidateLocation(); detailController.current?.abort(); detailRequestId.current += 1; setDetailOptions([]); setRegion(next); setDetailCategoryId(null); setBoundsDirty(false); setNearbyOpen(false); void execute({ mode: "REGION", categoryId: next.categoryId }); };
  const chooseDetail = (categoryId: number | null) => { invalidateLocation(); setDetailCategoryId(categoryId); setBoundsDirty(false); void execute({ mode: "REGION", categoryId: categoryId ?? region.categoryId }); };
  const runNearby = (radiusKm: number) => {
    const actionId = ++locationActionId.current; setNearbyRadius(radiusKm); setNearbyOpen(false);
    const search = (location: { lat: number; lng: number }) => { if (actionId !== locationActionId.current) return; setRegion(NATIONWIDE); setDetailOptions([]); setDetailCategoryId(null); setBoundsDirty(false); void execute({ mode: "NEARBY", ...location, radiusKm }); };
    const cached = locationRef.current;
    if (cached && currentTimeMs() - cached.recordedAt <= LOCATION_MAX_AGE_MS) { search(cached); return; }
    locationRef.current = null;
    if (!navigator.geolocation) { setError("이 기기에서는 위치 정보를 사용할 수 없습니다."); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => { if (actionId !== locationActionId.current) return; locationRef.current = { lat: coords.latitude, lng: coords.longitude, recordedAt: currentTimeMs() }; search(locationRef.current); }, () => { if (actionId === locationActionId.current) setError("위치 권한 없이도 지역을 선택해 정비소를 찾을 수 있습니다."); }, { maximumAge: LOCATION_MAX_AGE_MS, timeout: 8000 });
  };
  const searchBounds = () => { if (!viewportBounds) return; invalidateLocation(); setRegion(NATIONWIDE); setDetailOptions([]); setDetailCategoryId(null); const condition: SearchCondition = { mode: "BOUNDS", bounds: { ...viewportBounds } }; setBoundsDirty(false); void execute(condition); };
  const retry = () => { const attempt = retryAttempt.current; if (attempt) void execute(attempt.condition, attempt.page, attempt.append); };
  const loadMore = () => { const condition = confirmedCondition.current; if (!condition || !hasMore || requestState === "loading") return; void execute(condition, page + 1, true); };

  const controls = <div><div className="grid grid-cols-2 gap-2"><ServiceShopRegionPicker onSelect={chooseRegion} selected={region} /><div className="relative"><button aria-expanded={nearbyOpen} className="min-h-11 w-full rounded-xl border border-border px-3 text-left text-sm font-bold" onClick={() => setNearbyOpen((value) => !value)} type="button">내 주변 · {nearbyRadius}km</button>{nearbyOpen && <div className="absolute inset-x-0 top-full z-20 mt-1 grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface p-2 shadow">{[3, 5, 10].map((radius) => <button className="min-h-11 rounded-lg border border-border text-sm" key={radius} onClick={() => runNearby(radius)} type="button">{radius}km</button>)}</div>}</div></div>{detailOptions.length > 0 && <div aria-label="상세 지역" className="mt-3 flex gap-2 overflow-x-auto pb-2"><button aria-pressed={detailCategoryId === null} className="min-h-11 shrink-0 rounded-full border border-border px-4 text-sm aria-pressed:border-primary aria-pressed:bg-selected-background" onClick={() => chooseDetail(null)} type="button">전체</button>{detailOptions.map((option) => <button aria-pressed={detailCategoryId === option.categoryId} className="min-h-11 shrink-0 rounded-full border border-border px-4 text-sm aria-pressed:border-primary aria-pressed:bg-selected-background" key={option.categoryId} onClick={() => chooseDetail(option.categoryId)} type="button"><span>{option.categoryName}</span>{regionCounts?.has(option.categoryId) && <span className="ml-2 text-foreground-secondary">{regionCounts.get(option.categoryId)?.toLocaleString()}곳</span>}</button>)}</div>}</div>;
  const list = <div className="p-4"><div className="bg-surface pb-3">{controls}<p aria-live="polite" className="mt-3 text-sm text-foreground-secondary">{requestState === "loading" ? "불러오는 중입니다." : requestState === "idle" ? "지역을 선택하거나 내 주변 정비소를 찾아보세요." : `검색 결과 ${total.toLocaleString()}곳`}</p>{error && <div className="mt-2 flex items-center gap-2" role="alert"><p className="text-sm text-red-700">{error}</p>{mode !== "IDLE" && <button className="min-h-11 shrink-0 rounded-xl border border-border px-3 text-sm" onClick={retry} type="button">다시 시도</button>}</div>}</div>{requestState === "idle" && <div className="rounded-xl bg-surface-secondary px-4 py-8 text-center"><strong>정비소를 찾아보세요.</strong><p className="mt-2 text-sm text-foreground-secondary">지역을 선택하거나 내 주변 정비소를 찾아보세요.</p></div>}<ul className="space-y-2">{shops.map((shop) => <li key={shop.serviceShopId}><ServiceShopCard onSelect={setSelected} selected={selected === shop.serviceShopId} shop={shop} /></li>)}</ul>{requestState === "empty" && <p className="py-8 text-center text-sm text-foreground-secondary">조건에 맞는 정비소가 없습니다.</p>}{hasMore && <button className="mt-3 min-h-11 w-full rounded-xl border border-border disabled:opacity-50" disabled={requestState === "loading"} onClick={loadMore} type="button">{requestState === "loading" ? "불러오는 중" : "더 보기"}</button>}</div>;

  return <section aria-label="전국 정비소 탐색" className="flex flex-col border-y border-border bg-surface lg:h-[calc(100dvh-8rem)] lg:min-h-[640px] lg:flex-row lg:overflow-hidden"><aside className={`${panelOpen ? "lg:block" : "lg:hidden"} order-2 w-full lg:order-1 lg:w-[380px] lg:shrink-0 lg:overflow-y-auto`}>{list}</aside><div className="relative order-1 h-[clamp(240px,32dvh,280px)] w-full shrink-0 lg:order-2 lg:h-full lg:flex-1"><ServiceShopErrorBoundary fallback={<div className="flex h-full items-center justify-center bg-surface-secondary p-6 text-center text-sm text-foreground-secondary" role="alert">지도 구성 요소에 오류가 발생했습니다. 정비소 목록은 계속 이용할 수 있습니다.</div>}><ServiceShopMap clientId={naverMapClientId} focus={mapFocus} focusRevision={focusRevision} onBoundsDirty={(next) => { setViewportBounds(next); setBoundsDirty(true); }} onSelect={setSelected} resizeKey={String(panelOpen)} selectedShopId={selected} shops={shops} /></ServiceShopErrorBoundary>{boundsDirty && <button className="absolute left-1/2 top-3 min-h-11 -translate-x-1/2 rounded-xl bg-surface px-4 text-sm font-bold shadow" onClick={searchBounds} type="button">현 지도에서 다시 검색</button>}<button aria-expanded={panelOpen} className="absolute right-3 top-3 hidden min-h-11 rounded-xl border border-border bg-surface px-3 lg:block" onClick={() => setPanelOpen((value) => !value)} type="button">{panelOpen ? "패널 접기" : "패널 열기"}</button></div></section>;
}
