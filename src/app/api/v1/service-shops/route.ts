import { z } from "zod";
import { searchPublishedServiceShops } from "@/services/service-shop.service";

const querySchema = z.object({ mode: z.enum(["region", "nearby", "search", "bounds"]).default("region"), categoryId: z.coerce.number().int().positive().optional(), sido: z.string().trim().max(80).optional(), sigungu: z.string().trim().max(80).optional(), subdistrict: z.string().trim().max(80).optional(), dong: z.string().trim().max(80).optional(), q: z.string().trim().min(1).max(100).optional(), lat: z.coerce.number().min(33).max(39).optional(), lng: z.coerce.number().min(124).max(132).optional(), radiusKm: z.coerce.number().refine((value) => [3, 5, 10].includes(value)).default(3), south: z.coerce.number().min(33).max(39).optional(), west: z.coerce.number().min(124).max(132).optional(), north: z.coerce.number().min(33).max(39).optional(), east: z.coerce.number().min(124).max(132).optional(), page: z.coerce.number().int().positive().max(10000).default(1), limit: z.coerce.number().int().positive().max(50).default(20) }).superRefine((v, c) => { if (v.mode === "nearby" && (v.lat === undefined || v.lng === undefined)) c.addIssue({ code: "custom", message: "nearby requires coordinates" }); if (v.mode === "search" && !v.q) c.addIssue({ code: "custom", message: "search requires q" }); if (v.mode === "bounds" && [v.south, v.west, v.north, v.east].some((x) => x === undefined || !Number.isFinite(x))) c.addIssue({ code: "custom", message: "bounds requires a complete viewport" }); if (v.mode === "bounds" && v.south !== undefined && v.north !== undefined && v.west !== undefined && v.east !== undefined && (v.south >= v.north || v.west >= v.east)) c.addIssue({ code: "custom", message: "invalid viewport" }); });

export async function GET(request: Request) {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success || parsed.data.mode === "nearby") return Response.json({ error: "INVALID_QUERY" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try { return Response.json(await searchPublishedServiceShops(parsed.data), { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "SERVICE_SHOP_SEARCH_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}

// Coordinates are accepted only in the request body so they are not placed in URL, cache keys, or routine access logs.
export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "INVALID_QUERY" }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
  const parsed = querySchema.safeParse(body);
  if (!parsed.success || parsed.data.mode !== "nearby") return Response.json({ error: "INVALID_QUERY" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try { return Response.json(await searchPublishedServiceShops(parsed.data), { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "SERVICE_SHOP_SEARCH_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
