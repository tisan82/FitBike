import type { Metadata } from "next";
import { ServiceShopExplorer } from "@/features/service-shop/components/ServiceShopExplorer";
const title = "전국 오토바이 정비소 찾기"; const description = "지역을 선택하거나 내 주변의 오토바이 정비소 정보를 찾아보세요.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/shops" }, robots: { index: true, follow: true }, openGraph: { type: "website", title, description, url: "/shops" }, other: { "format-detection": "telephone=no" } };
export default function ServiceShopsPage() { return <main className="w-full"><header className="border-b border-border bg-surface px-4 py-3"><h1 className="text-xl font-bold">{title}</h1><p className="mt-1 text-sm text-foreground-secondary">영업 여부와 실제 정비 가능 항목은 방문 전에 업체에 확인하세요.</p></header><ServiceShopExplorer naverMapClientId={process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID?.trim() || null} /></main>; }
