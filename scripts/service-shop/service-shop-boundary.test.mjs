import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("public DTO excludes reviews and ratings", async () => {
  const [types, service] = await Promise.all([read("src/features/service-shop/types/service-shop.types.ts"), read("src/services/service-shop.service.ts")]);
  for (const field of ["externalRating", "externalReviewCount", "reviewSummary", "reviewKeywords", "businessHours"]) {
    assert.equal(types.includes(field), false);
    assert.equal(service.includes(field), false);
  }
});

test("nearby coordinates use POST and public search preserves RLS", async () => {
  const [route, migration] = await Promise.all([read("src/app/api/v1/service-shops/route.ts"), read("supabase/migrations/20261202052919_fitbike_service_shop_search_rpc_v1_v2_read_only.sql")]);
  assert.match(route, /parsed\.data\.mode === "nearby"/);
  assert.match(route, /export async function POST/);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /is_active = true and s\.verification_status in \('VERIFIED', 'DISCOVERED'\)/i);
});

test("region picker shares the all-category cache and keeps five recent choices", async () => {
  const [picker, explorer, route, cache] = await Promise.all([read("src/features/service-shop/components/ServiceShopRegionPicker.tsx"), read("src/features/service-shop/components/ServiceShopExplorer.tsx"), read("src/app/api/v1/service-shops/regions/route.ts"), read("src/features/service-shop/services/service-region-category.client.ts")]);
  assert.match(picker, /loadServiceRegionCategories/);
  assert.match(explorer, /preloadServiceRegionCategories/);
  assert.match(cache, /pendingCategories/);
  assert.match(cache, /regions\?scope=all/);
  assert.match(picker, /fitbike\.recent-service-regions\.v1/);
  assert.match(picker, /slice\(0, 5\)/);
  assert.match(explorer, /categoryId: categoryId \?\? region\.categoryId/);
  assert.match(route, /getServiceRegionCategoryOptions/);
  assert.match(route, /max-age=86400/);
});

test("all search modes fail closed when RPC fails", async () => {
  const [service, migration] = await Promise.all([read("src/services/service-shop.service.ts"), read("supabase/migrations/20261202052919_fitbike_service_shop_search_rpc_v1_v2_read_only.sql")]);
  assert.match(service, /if \(error\) throw error/);
  assert.doesNotMatch(service, /search(?:Nearby)?WithoutRpc|\.limit\(1000\)/);
  assert.doesNotMatch(migration, /(?:create|drop) policy|alter table/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /get_service_region_category_shop_ids/);
  assert.match(migration, /SERVICE_REGION_CATEGORY_INVALID/);
  assert.match(migration, /revoke all on function public\.service_shop_search_v2[\s\S]+from public/i);
});

test("nearby and bounds clear the selected category", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.match(explorer, /const runNearby[\s\S]+setRegion\(NATIONWIDE\)[\s\S]+mode: "NEARBY"/);
  assert.match(explorer, /const searchBounds[\s\S]+setRegion\(NATIONWIDE\)[\s\S]+mode: "BOUNDS"/);
});

test("region counts are independently cached, validated, and rendered without blocking categories", async () => {
  const [picker, explorer, route, cache, service] = await Promise.all([
    read("src/features/service-shop/components/ServiceShopRegionPicker.tsx"),
    read("src/features/service-shop/components/ServiceShopExplorer.tsx"),
    read("src/app/api/v1/service-shops/regions/counts/route.ts"),
    read("src/features/service-shop/services/service-region-category.client.ts"),
    read("src/services/service-shop.service.ts"),
  ]);
  assert.match(service, /get_service_region_category_counts_v1/);
  assert.match(service, /Number\.isSafeInteger/);
  assert.match(route, /max-age=600/);
  assert.match(route, /status: 503/);
  assert.match(cache, /pendingCounts/);
  assert.match(cache, /countListeners/);
  assert.match(picker, /void loadServiceRegionCategoryCounts\(\)\.catch/);
  assert.match(picker, /roots\.every\(\(root\) => counts\?\.has/);
  assert.match(picker, /visibleRecent/);
  assert.match(explorer, /regionCounts\?\.has\(option\.categoryId\)/);
  assert.doesNotMatch(explorer, /loadServiceRegionCategoryCounts/);
});

test("reconciled Production migrations retain their exact checksums", async () => {
  const migrations = [
    ["supabase/migrations/20261202060355_fitbike_publish_imported_service_shops_20261202.sql", "a6e84dc2e741746370073f1aaef3d470"],
    ["supabase/migrations/20261203085450_fitbike_service_region_category_counts_v1.sql", "f162eac3ff366dbe9c837a017352f1ed"],
    ["supabase/migrations/20261204021520_fitbike_service_shop_phone_priority_v1.sql", "9a916ec06f8e638f520279e68ad34a27"],
  ];
  for (const [path, checksum] of migrations) {
    const sql = await read(path);
    assert.equal(createHash("md5").update(sql).digest("hex"), checksum);
  }
});

test("mobile explorer starts idle without search UI or an initial shop request", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.match(explorer, /useState<SearchMode>\("IDLE"\)/);
  assert.match(explorer, /h-\[clamp\(240px,32dvh,280px\)\]/);
  assert.doesNotMatch(explorer, /<form|queryInput|Bottom Sheet|mobileView|position: fixed/);
  assert.doesNotMatch(explorer, /useEffect\(\(\) => \{ queueMicrotask\(\(\) => void load/);
});

test("requests are cancellable and region popup is portaled", async () => {
  const [explorer, picker] = await Promise.all([read("src/features/service-shop/components/ServiceShopExplorer.tsx"), read("src/features/service-shop/components/ServiceShopRegionPicker.tsx")]);
  assert.match(explorer, /new AbortController\(\)/);
  assert.match(explorer, /requestController\.current\?\.abort\(\)/);
  assert.match(picker, /createPortal/);
  assert.match(picker, /document\.body\.style\.overflow = "hidden"/);
  assert.match(picker, /event\.key === "Escape"/);
});

test("confirmed search conditions drive retry and pagination", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.match(explorer, /confirmedCondition\.current = condition; retryAttempt\.current = \{ condition, page: targetPage, append \}/);
  assert.match(explorer, /const retry = \(\) => \{ const attempt = retryAttempt\.current/);
  assert.match(explorer, /const loadMore = \(\) => \{ const condition = confirmedCondition\.current/);
  assert.match(explorer, /setHasMore\(data\.hasMore\)/);
  assert.doesNotMatch(explorer, /shops\.length < total/);
  assert.match(explorer, /viewportBounds/);
  assert.match(explorer, /mode: "BOUNDS", bounds: \{ \.\.\.viewportBounds \}/);
});

test("location callbacks expire and cannot override a newer action", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.match(explorer, /LOCATION_MAX_AGE_MS = 5 \* 60 \* 1000/);
  assert.match(explorer, /actionId !== locationActionId\.current/);
  assert.match(explorer, /const invalidateLocation/);
  assert.match(explorer, /maximumAge: LOCATION_MAX_AGE_MS/);
});

test("map caps markers and fits only a new result set", async () => {
  const map = await read("src/features/service-shop/components/ServiceShopMap.tsx");
  assert.match(map, /visible = positioned\.slice\(0, 100\)/);
  assert.match(map, /visible\[visible\.length - 1\] = selected/);
  assert.doesNotMatch(map, /visible\.push\(selected\)/);
  assert.match(map, /focusRevision/);
  assert.match(map, /NAVER_MAP_SDK_TIMEOUT/);
  assert.match(map, /지도를 불러오는 중입니다/);
  assert.match(map, /markers\.current\.has/);
  assert.match(map, /Event\.removeListener\(entry\.listener\)/);
  assert.doesNotMatch(map, /entry\.listener\.remove/);
  assert.match(map, /entry\.contentRect\.width === lastSize\.current\.width/);
});

test("map lifecycle uses official cleanup and restores mode-specific focus", async () => {
  const map = await read("src/features/service-shop/components/ServiceShopMap.tsx");
  assert.match(map, /map\.current\.destroy\(\)/);
  assert.match(map, /instance\.fitBounds/);
  assert.match(map, /focus\.mode === "NEARBY"/);
  assert.match(map, /focus\.mode === "BOUNDS"/);
  assert.match(map, /setRetryRevision/);
  assert.match(map, /reportMapError\("map-init"/);
});

test("pagination deduplicates requests and clipboard failures are handled", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.match(explorer, /inFlightKey\.current === key/);
  assert.match(explorer, /data\.items\.filter/);
  assert.match(explorer, /await navigator\.clipboard\.writeText/);
  assert.match(explorer, /show\("복사하지 못했습니다\. 다시 시도해 주세요\.", "error"\)/);
});

test("shop cards expose compact independent phone, copy and map actions", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.doesNotMatch(explorer, /href=\{`tel:\$\{shop\.phone\}`\}/);
  assert.match(explorer, /연락처 복사/);
  assert.match(explorer, /네이버 지도에서 보기/);
  assert.doesNotMatch(explorer, /직선거리|>전화<|>연락처 복사<|네이버 지도에서 보기<\/a>/);
});

test("phone copy uses shared toast and phone is not a direct link", async () => {
  const [explorer, toast, globals, providers, migration] = await Promise.all([
    read("src/features/service-shop/components/ServiceShopExplorer.tsx"),
    read("src/components/ui/ToastProvider.tsx"),
    read("src/app/globals.css"),
    read("src/app/providers.tsx"),
    read("supabase/migrations/20261204021520_fitbike_service_shop_phone_priority_v1.sql"),
  ]);
  assert.match(explorer, /useToast/);
  assert.match(explorer, /show\("복사 완료", "success"\)/);
  assert.match(explorer, /show\("복사하지 못했습니다\. 다시 시도해 주세요\.", "error"\)/);
  assert.doesNotMatch(explorer, /href=\{`tel:/);
  assert.match(explorer, /event\.stopPropagation\(\)/);
  assert.match(toast, /setTimeout\(\(\) => \{ setClosing\(true\)/);
  assert.match(toast, /1800/);
  assert.match(toast, /fitbike-toast-in/);
  assert.match(globals, /prefers-reduced-motion/);
  assert.match(toast, /aria-live="polite"/);
  assert.match(providers, /ToastProvider/);
  assert.match(migration, /nullif\(btrim\(f\.phone\), ''''\) is not null/);
});

test("service shop phone presentation trims blank values and prevents mobile auto-linking", async () => {
  const [explorer, page, screen] = await Promise.all([
    read("src/features/service-shop/components/ServiceShopExplorer.tsx"),
    read("src/app/shops/page.tsx"),
    read("docs/02_framework/SCREEN.md"),
  ]);
  assert.match(explorer, /typeof shop\.phone === "string" \? shop\.phone\.trim\(\) : ""/);
  assert.match(explorer, /phone &&/);
  assert.match(explorer, /shrink-0 text-\[#A1A1AA\]/);
  assert.match(page, /format-detection/);
  assert.match(page, /telephone=no/);
  assert.match(screen, /자동 전화번호 변환/);
  assert.doesNotMatch(screen, /전화번호는 `tel:` 링크/);
});

test("idle map movement exposes explicit bounds search", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.match(explorer, /boundsDirty && <button/);
  assert.doesNotMatch(explorer, /boundsDirty && mode !== "IDLE"/);
  assert.match(explorer, /setDetailOptions\(\[\]\); setRegion\(next\)/);
  assert.match(explorer, /grid grid-cols-2 gap-2/);
});
