"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ServiceShop } from "@/features/service-shop/types/service-shop.types";

type Coord = { lat(): number; lng(): number };
type LatLngBounds = { getSW(): Coord; getNE(): Coord };
type MapEventListener = object;
type MapObject = { destroy(): void; fitBounds(bounds: object[], options?: { top?: number; right?: number; bottom?: number; left?: number; maxZoom?: number }): void; setCenter(point: object): void; setZoom(level: number): void; getBounds(): LatLngBounds };
type Marker = { setMap(map: MapObject | null): void };
type Naver = { maps: { Map: new (node: HTMLElement, option: { center: object; zoom: number }) => MapObject; LatLng: new (lat: number, lng: number) => object; Marker: new (option: { map: MapObject; position: object; title: string }) => Marker; Event: { addListener(target: MapObject | Marker, name: string, callback: () => void): MapEventListener; removeListener(listeners: MapEventListener | MapEventListener[]): void; trigger(target: MapObject, name: string): void } } };
function getNaver() { return (window as Window & { naver?: Naver }).naver ?? null; }
function reportMapError(stage: string, error: unknown) { console.error("[service-shop-map]", { stage, error: error instanceof Error ? error.message : String(error) }); }

export type Bounds = { south: number; west: number; north: number; east: number };
export type MapFocus = { mode: "IDLE" | "REGION" | "BOUNDS" } | { mode: "NEARBY"; lat: number; lng: number; radiusKm: number };
type MarkerEntry = { marker: Marker; listener: MapEventListener; signature: string };

export function ServiceShopMap({ shops, clientId, selectedShopId, onSelect, onBoundsDirty, resizeKey, focus, focusRevision }: { shops: ServiceShop[]; clientId: string | null; selectedShopId: number | null; onSelect(id: number): void; onBoundsDirty(bounds: Bounds): void; resizeKey: string; focus: MapFocus; focusRevision: number }) {
  const node = useRef<HTMLDivElement>(null), map = useRef<MapObject | null>(null), markers = useRef(new Map<number, MarkerEntry>()), mapListeners = useRef<MapEventListener[]>([]), ignoreIdle = useRef(true);
  const resizeFrame = useRef<number | null>(null), resizeTimer = useRef<number | null>(null), lastSize = useRef({ width: 0, height: 0 }), sdkLoadAttempt = useRef(0);
  const onSelectRef = useRef(onSelect), onBoundsDirtyRef = useRef(onBoundsDirty), shopsRef = useRef(shops);
  const [sdkState, setSdkState] = useState<"loading" | "ready" | "error">(clientId ? "loading" : "error"), [mapState, setMapState] = useState<"pending" | "ready" | "error">("pending"), [retryRevision, setRetryRevision] = useState(0);
  useEffect(() => { onSelectRef.current = onSelect; onBoundsDirtyRef.current = onBoundsDirty; shopsRef.current = shops; });

  const clearMap = useCallback(() => {
    const naver = getNaver();
    if (naver) { for (const entry of markers.current.values()) { naver.maps.Event.removeListener(entry.listener); entry.marker.setMap(null); } if (mapListeners.current.length > 0) naver.maps.Event.removeListener(mapListeners.current); }
    markers.current.clear(); mapListeners.current = [];
    if (map.current) { try { map.current.destroy(); } catch (error) { reportMapError("map-destroy", error); } map.current = null; }
    if (resizeFrame.current !== null) cancelAnimationFrame(resizeFrame.current); if (resizeTimer.current !== null) window.clearTimeout(resizeTimer.current);
    resizeFrame.current = null; resizeTimer.current = null; lastSize.current = { width: 0, height: 0 };
  }, []);

  useEffect(() => {
    if (!clientId) { queueMicrotask(() => setSdkState("error")); return; }
    if (getNaver()) { queueMicrotask(() => setSdkState("ready")); return; }
    const attempt = ++sdkLoadAttempt.current;
    const known = document.querySelector<HTMLScriptElement>("script[data-fitbike-naver-map]"), script = known ?? document.createElement("script");
    const timeout = window.setTimeout(() => { if (attempt === sdkLoadAttempt.current) { sdkLoadAttempt.current += 1; reportMapError("sdk-timeout", new Error("NAVER_MAP_SDK_TIMEOUT")); setSdkState("error"); } }, 10000);
    const ready = () => { if (attempt !== sdkLoadAttempt.current) return; window.clearTimeout(timeout); if (getNaver()) setSdkState("ready"); else { reportMapError("sdk-load", new Error("NAVER_MAP_GLOBAL_MISSING")); setSdkState("error"); } };
    const failed = () => { if (attempt !== sdkLoadAttempt.current) return; window.clearTimeout(timeout); reportMapError("sdk-load", new Error("NAVER_MAP_SCRIPT_FAILED")); setSdkState("error"); };
    script.addEventListener("load", ready); script.addEventListener("error", failed);
    if (!known) { script.async = true; script.dataset.fitbikeNaverMap = "true"; script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(clientId)}`; document.head.appendChild(script); }
    return () => { window.clearTimeout(timeout); script.removeEventListener("load", ready); script.removeEventListener("error", failed); };
  }, [clientId, retryRevision]);

  useEffect(() => {
    const naver = getNaver(); if (sdkState !== "ready" || !naver || !node.current) return;
    clearMap(); ignoreIdle.current = true;
    try { const instance = new naver.maps.Map(node.current, { center: new naver.maps.LatLng(36.5, 127.8), zoom: 7 }); map.current = instance; mapListeners.current.push(naver.maps.Event.addListener(instance, "idle", () => { if (ignoreIdle.current) { ignoreIdle.current = false; return; } const bounds = map.current?.getBounds(); if (!bounds) return; const sw = bounds.getSW(), ne = bounds.getNE(); onBoundsDirtyRef.current({ south: sw.lat(), west: sw.lng(), north: ne.lat(), east: ne.lng() }); })); queueMicrotask(() => setMapState("ready")); }
    catch (error) { reportMapError("map-init", error); clearMap(); queueMicrotask(() => setMapState("error")); }
    return clearMap;
  }, [clearMap, retryRevision, sdkState]);

  useEffect(() => {
    const naver = getNaver(); if (!naver || !map.current || mapState !== "ready") return;
    try { const positioned = shops.filter((shop) => shop.latitude !== null && shop.longitude !== null), visible = positioned.slice(0, 100), selected = positioned.find((shop) => shop.serviceShopId === selectedShopId); if (selected && visible.length > 0 && !visible.some((shop) => shop.serviceShopId === selected.serviceShopId)) visible[visible.length - 1] = selected; const desired = new Map(visible.map((shop) => [shop.serviceShopId, shop]));
      for (const [id, entry] of markers.current) { const shop = desired.get(id), signature = shop ? `${shop.latitude}:${shop.longitude}:${shop.shopName}` : null; if (signature !== entry.signature) { naver.maps.Event.removeListener(entry.listener); entry.marker.setMap(null); markers.current.delete(id); } }
      for (const shop of visible) { if (markers.current.has(shop.serviceShopId)) continue; const marker = new naver.maps.Marker({ map: map.current, position: new naver.maps.LatLng(shop.latitude!, shop.longitude!), title: shop.shopName }); const listener = naver.maps.Event.addListener(marker, "click", () => { onSelectRef.current(shop.serviceShopId); document.getElementById(`service-shop-${shop.serviceShopId}`)?.scrollIntoView({ block: "nearest" }); }); markers.current.set(shop.serviceShopId, { marker, listener, signature: `${shop.latitude}:${shop.longitude}:${shop.shopName}` }); }
    } catch (error) { reportMapError("marker-sync", error); clearMap(); queueMicrotask(() => setMapState("error")); }
  }, [clearMap, mapState, selectedShopId, shops]);

  useEffect(() => {
    const naver = getNaver(), instance = map.current; if (!naver || !instance || mapState !== "ready") return;
    try { if (focus.mode === "BOUNDS") return; ignoreIdle.current = true; if (focus.mode === "IDLE") { instance.setCenter(new naver.maps.LatLng(36.5, 127.8)); instance.setZoom(7); return; }
      if (focus.mode === "NEARBY") { const latDelta = focus.radiusKm / 111, lngDelta = focus.radiusKm / (111 * Math.max(Math.cos(focus.lat * Math.PI / 180), 0.2)); instance.fitBounds([new naver.maps.LatLng(focus.lat - latDelta, focus.lng - lngDelta), new naver.maps.LatLng(focus.lat + latDelta, focus.lng + lngDelta)], { top: 32, right: 32, bottom: 32, left: 32, maxZoom: 14 }); return; }
      const positioned = shopsRef.current.filter((shop) => shop.latitude !== null && shop.longitude !== null); if (positioned.length === 1) { instance.setCenter(new naver.maps.LatLng(positioned[0].latitude!, positioned[0].longitude!)); instance.setZoom(14); } else if (positioned.length > 1) instance.fitBounds(positioned.map((shop) => new naver.maps.LatLng(shop.latitude!, shop.longitude!)), { top: 40, right: 40, bottom: 40, left: 40, maxZoom: 13 });
    } catch (error) { reportMapError("map-focus", error); clearMap(); queueMicrotask(() => setMapState("error")); }
  }, [clearMap, focus, focusRevision, mapState, retryRevision]);

  useEffect(() => { const naver = getNaver(), selected = shops.find((shop) => shop.serviceShopId === selectedShopId); if (!naver || !map.current || mapState !== "ready" || selected?.latitude == null || selected.longitude == null) return; try { ignoreIdle.current = true; map.current.setCenter(new naver.maps.LatLng(selected.latitude, selected.longitude)); map.current.setZoom(14); } catch (error) { reportMapError("shop-focus", error); clearMap(); queueMicrotask(() => setMapState("error")); } }, [clearMap, mapState, selectedShopId, shops]);
  useEffect(() => { const naver = getNaver(); if (!naver || !map.current || mapState !== "ready") return; ignoreIdle.current = true; resizeTimer.current = window.setTimeout(() => { if (map.current) naver.maps.Event.trigger(map.current, "resize"); }, 0); return () => { if (resizeTimer.current !== null) window.clearTimeout(resizeTimer.current); }; }, [mapState, resizeKey]);
  useEffect(() => { const naver = getNaver(); if (!naver || !node.current || !map.current || mapState !== "ready" || typeof ResizeObserver === "undefined") return; const observer = new ResizeObserver(([entry]) => { if (!entry || (entry.contentRect.width === lastSize.current.width && entry.contentRect.height === lastSize.current.height)) return; lastSize.current = { width: entry.contentRect.width, height: entry.contentRect.height }; if (resizeFrame.current !== null) cancelAnimationFrame(resizeFrame.current); resizeFrame.current = requestAnimationFrame(() => { resizeFrame.current = null; if (map.current) { ignoreIdle.current = true; naver.maps.Event.trigger(map.current, "resize"); } }); }); observer.observe(node.current); return () => { observer.disconnect(); if (resizeFrame.current !== null) cancelAnimationFrame(resizeFrame.current); }; }, [mapState]);

  const retry = () => { clearMap(); if (!getNaver()) document.querySelector<HTMLScriptElement>("script[data-fitbike-naver-map]")?.remove(); setMapState("pending"); setSdkState(getNaver() ? "ready" : "loading"); setRetryRevision((value) => value + 1); };
  if (!clientId || sdkState === "error" || mapState === "error") return <div className="flex h-full flex-col items-center justify-center gap-3 bg-surface-secondary p-6 text-center text-sm text-foreground-secondary" role="alert"><p>지도를 불러올 수 없습니다. 정비소 목록은 계속 이용할 수 있습니다.</p>{clientId && <button className="min-h-11 rounded-xl border border-border bg-surface px-4 font-bold" onClick={retry} type="button">지도 다시 시도</button>}</div>;
  return <div className="relative h-full w-full bg-surface-secondary"><div aria-label="정비소 지도" className="h-full w-full" ref={node} />{(sdkState === "loading" || mapState === "pending") && <p className="absolute inset-0 flex items-center justify-center text-sm text-foreground-secondary" role="status">지도를 불러오는 중입니다.</p>}</div>;
}
