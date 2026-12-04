import ipaddr from "npm:ipaddr.js@2.2.0";

export function sourceUrl(value: unknown): URL {
  let url: URL;
  try { url = new URL(String(value)); } catch { throw Error("SOURCE_URL_INVALID"); }
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash || !host.includes(".") || /(^|\.)(localhost|local|internal|test|invalid|example)$/.test(host) || host === "metadata.google.internal" || (ipaddr.isValid(host) && !publicIp(host))) throw Error("SOURCE_URL_UNSAFE");
  return url;
}

function publicIp(value: string) {
  try { const parsed = ipaddr.parse(value); return parsed.range() === "unicast" && (parsed.kind() !== "ipv6" || parsed.match(ipaddr.parse("2000::"), 3)); } catch { return false; }
}

async function resolvePublic(url: URL, signal: AbortSignal) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host)) { if (!publicIp(host)) throw Error("SOURCE_IP_UNSAFE"); return host; }
  const answers = (await Promise.all(["A", "AAAA"].map(async type => {
    const endpoint = new URL("https://cloudflare-dns.com/dns-query"); endpoint.searchParams.set("name", host); endpoint.searchParams.set("type", type);
    const response = await fetch(endpoint, { signal, redirect: "error", headers: { accept: "application/dns-json" } });
    if (!response.ok) throw Error("SOURCE_DNS_FAILED");
    const body = await response.json() as { Status?: number; Answer?: Array<{ type: number; data: string }> };
    if (body.Status !== 0) throw Error("SOURCE_DNS_FAILED");
    return (body.Answer ?? []).filter(answer => answer.type === 1 || answer.type === 28).map(answer => answer.data);
  }))).flat();
  if (!answers.length || !answers.every(publicIp)) throw Error("SOURCE_IP_UNSAFE");
  return answers.find(address => ipaddr.parse(address).kind() === "ipv4") ?? answers[0];
}

export function verifySourceSignature(bytes: Uint8Array, mime: string) {
  const header = new TextDecoder().decode(bytes.subarray(0, 12));
  const valid = mime === "image/png" ? bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value) : mime === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : mime === "image/webp" ? header.startsWith("RIFF") && header.slice(8, 12) === "WEBP" : false;
  if (!valid) throw Error("SOURCE_SIGNATURE_INVALID");
}

export type Download = { bytes: Uint8Array; mime: string; finalUrl: string };
export async function downloadSource(value: unknown): Promise<Download> {
  const signal = AbortSignal.timeout(20000); let current = sourceUrl(value);
  for (let hop = 0; hop <= 4; hop++) {
    await resolvePublic(current, signal);
    const response = await fetch(current, { redirect: "manual", signal, headers: { accept: "image/png,image/jpeg,image/webp", "accept-encoding": "identity", "user-agent": "FitBike-Model-Image-MCP/0.2" } });
    if ([301, 302, 303, 307, 308].includes(response.status)) { const location = response.headers.get("location"); if (!location || hop === 4) throw Error("SOURCE_REDIRECT_INVALID"); current = sourceUrl(new URL(location, current).href); continue; }
    if (!response.ok) throw Error(`SOURCE_HTTP_${response.status}`);
    const mime = (response.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase();
    if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) throw Error("SOURCE_MIME_INVALID");
    const length = response.headers.get("content-length"); if (length && (!/^\d+$/.test(length) || Number(length) > 8 * 1024 * 1024)) throw Error("SOURCE_TOO_LARGE");
    const bytes = new Uint8Array(await response.arrayBuffer()); if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw Error("SOURCE_TOO_LARGE");
    verifySourceSignature(bytes, mime); return { bytes, mime, finalUrl: current.href };
  }
  throw Error("SOURCE_REDIRECT_LIMIT");
}
