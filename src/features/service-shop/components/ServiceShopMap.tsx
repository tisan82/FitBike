"use client";

import { useEffect, useRef, useState } from "react";
import type { ServiceShop } from "@/features/service-shop/types/service-shop.types";

type LatLngBounds = { getSW(): { lat(): number; lng(): number }; getNE(): { lat(): number; lng(): number } };
type MapObject = { setCenter(point: object): void; setZoom(level: number): void; getBounds(): LatLngBounds };
type Marker = { setMap(map: MapObject | null): void };
type Listener = { remove(): void };
type Naver = { maps: { Map: new (node: HTMLElement, option: { center: object; zoom: number }) => MapObject; LatLng: new (lat: number, lng: number) => object; Marker: new (option: { map: MapObject; position: object; title: string }) => Marker; Event: { addListener(target: MapObject | Marker, name: string, callback: () => void): Listener; trigger(target: MapObject, name: string): void } } };
function getNaver() { return (window as Window & { naver?: Naver }).naver ?? null; }
export type Bounds = { south: number; west: number; north: number; east: number };
type MarkerEntry = { marker: Marker; listener: Listener; signature: string };

export function ServiceShopMap({ shops, clientId, selectedShopId, onSelect, onBoundsDirty, resizeKey, fitRevision }: { shops: ServiceShop[]; clientId: string | null; selectedShopId: number | null; onSelect(id: number): void; onBoundsDirty(bounds: Bounds): void; resizeKey: string; fitRevision: number }) {
  const node = useRef<HTMLDivElement>(null), map = useRef<MapObject | null>(null), markers = useRef(new Map<number, MarkerEntry>()), mapListeners = useRef<Listener[]>([]), ignoreIdle = useRef(true);
  const resizeFrame = useRef<number | null>(null), lastSize = useRef({ width: 0, height: 0 });
  const onSelectRef = useRef(onSelect), onBoundsDirtyRef = useRef(onBoundsDirty), fitShopsRef = useRef(shops);
  const [sdkReady, setSdkReady] = useState(false), [sdkError, setSdkError] = useState(false);
  useEffect(() => { onSelectRef.current = onSelect; onBoundsDirtyRef.current = onBoundsDirty; fitShopsRef.current = shops; });
  useEffect(() => {
    if (!clientId) return;
    if (getNaver()) { queueMicrotask(() => setSdkReady(true)); return; }
    const known = document.querySelector<HTMLScriptElement>("script[data-fitbike-naver-map]");
    const timeout = window.setTimeout(() => setSdkError(true), 10000);
    const ready = () => { window.clearTimeout(timeout); if (getNaver()) setSdkReady(true); else setSdkError(true); }; const failed = () => { window.clearTimeout(timeout); setSdkError(true); };
    if (known) { known.addEventListener("load", ready, { once: true }); known.addEventListener("error", failed, { once: true }); return () => { window.clearTimeout(timeout); known.removeEventListener("load", ready); known.removeEventListener("error", failed); }; }
    const script = document.createElement("script"); script.async = true; script.dataset.fitbikeNaverMap = "true"; script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(clientId)}`; script.addEventListener("load", ready, { once: true }); script.addEventListener("error", failed, { once: true }); document.head.appendChild(script);
    return () => { window.clearTimeout(timeout); script.removeEventListener("load", ready); script.removeEventListener("error", failed); };
  }, [clientId]);
  useEffect(() => {
    const naver = getNaver(); if (!sdkReady || !naver || !node.current || map.current) return;
    map.current = new naver.maps.Map(node.current, { center: new naver.maps.LatLng(36.5, 127.8), zoom: 7 });
    mapListeners.current.push(naver.maps.Event.addListener(map.current, "idle", () => { if (ignoreIdle.current) { ignoreIdle.current = false; return; } const bounds = map.current?.getBounds(); if (!bounds) return; const sw = bounds.getSW(), ne = bounds.getNE(); onBoundsDirtyRef.current({ south: sw.lat(), west: sw.lng(), north: ne.lat(), east: ne.lng() }); }));
  }, [sdkReady]);
  useEffect(() => {
    const naver = getNaver(); if (!naver || !map.current) return;
    const positioned = shops.filter((shop) => shop.latitude !== null && shop.longitude !== null);
    const visible = positioned.slice(0, 100);
    const selected = positioned.find((shop) => shop.serviceShopId === selectedShopId);
    if (selected && visible.length > 0 && !visible.some((shop) => shop.serviceShopId === selected.serviceShopId)) visible[visible.length - 1] = selected;
    const desired = new Map(visible.map((shop) => [shop.serviceShopId, shop]));
    for (const [id, entry] of markers.current) {
      const shop = desired.get(id), signature = shop ? `${shop.latitude}:${shop.longitude}:${shop.shopName}` : null;
      if (signature !== entry.signature) { entry.listener.remove(); entry.marker.setMap(null); markers.current.delete(id); }
    }
    for (const shop of visible) {
      if (markers.current.has(shop.serviceShopId)) continue;
      const marker = new naver.maps.Marker({ map: map.current!, position: new naver.maps.LatLng(shop.latitude!, shop.longitude!), title: shop.shopName });
      const listener = naver.maps.Event.addListener(marker, "click", () => { onSelectRef.current(shop.serviceShopId); document.getElementById(`service-shop-${shop.serviceShopId}`)?.scrollIntoView({ block: "nearest" }); });
      markers.current.set(shop.serviceShopId, { marker, listener, signature: `${shop.latitude}:${shop.longitude}:${shop.shopName}` });
    }
  }, [shops, sdkReady, selectedShopId]);
  useEffect(() => { const naver = getNaver(), selected = shops.find((shop) => shop.serviceShopId === selectedShopId); if (!naver || !map.current || selected?.latitude == null || selected.longitude == null) return; ignoreIdle.current = true; map.current.setCenter(new naver.maps.LatLng(selected.latitude, selected.longitude)); map.current.setZoom(14); }, [selectedShopId, shops]);
  useEffect(() => { const naver = getNaver(), positioned = fitShopsRef.current.filter((shop) => shop.latitude !== null && shop.longitude !== null); if (!naver || !map.current || positioned.length === 0) return; const latitude = positioned.reduce((sum, shop) => sum + shop.latitude!, 0) / positioned.length, longitude = positioned.reduce((sum, shop) => sum + shop.longitude!, 0) / positioned.length; ignoreIdle.current = true; map.current.setCenter(new naver.maps.LatLng(latitude, longitude)); map.current.setZoom(positioned.length === 1 ? 14 : 11); }, [fitRevision]);
  useEffect(() => { const naver = getNaver(); if (!naver || !map.current) return; const timer = window.setTimeout(() => naver.maps.Event.trigger(map.current!, "resize"), 0); return () => window.clearTimeout(timer); }, [resizeKey]);
  useEffect(() => { const naver = getNaver(); if (!naver || !node.current || !map.current || typeof ResizeObserver === "undefined") return; const observer = new ResizeObserver(([entry]) => { if (!entry || (entry.contentRect.width === lastSize.current.width && entry.contentRect.height === lastSize.current.height)) return; lastSize.current = { width: entry.contentRect.width, height: entry.contentRect.height }; if (resizeFrame.current !== null) cancelAnimationFrame(resizeFrame.current); resizeFrame.current = requestAnimationFrame(() => { resizeFrame.current = null; if (map.current) naver.maps.Event.trigger(map.current, "resize"); }); }); observer.observe(node.current); return () => { observer.disconnect(); if (resizeFrame.current !== null) cancelAnimationFrame(resizeFrame.current); }; }, [sdkReady]);
  useEffect(() => () => { mapListeners.current.forEach((listener) => listener.remove()); for (const entry of markers.current.values()) { entry.listener.remove(); entry.marker.setMap(null); } markers.current.clear(); }, []);
  if (!clientId || sdkError) return <div className="flex h-full items-center justify-center bg-surface-secondary p-6 text-center text-sm text-foreground-secondary" role="status">지도를 불러올 수 없습니다. 지역 또는 내 주변 목록 조회는 계속 사용할 수 있습니다.</div>;
  return <div className="relative h-full w-full bg-surface-secondary"><div aria-label="정비소 지도" className="h-full w-full" ref={node} />{!sdkReady && <p className="absolute inset-0 flex items-center justify-center text-sm text-foreground-secondary" role="status">지도를 불러오는 중입니다.</p>}</div>;
}
