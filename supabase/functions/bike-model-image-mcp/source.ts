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

async function fetchPinned(url: URL, address: string, signal: AbortSignal) {
  let connection: Deno.Conn | null = null;
  try {
    connection = await Deno.connect({ hostname: address, port: 443 });
    const tls = await Deno.startTls(connection as Deno.TcpConn, { hostname: url.hostname });
    connection = tls;
    const request = new TextEncoder().encode(`GET ${url.pathname + url.search} HTTP/1.1\r\nHost: ${url.host}\r\nUser-Agent: FitBike-Model-Image-MCP/0.3\r\nAccept: image/png,image/jpeg,image/webp\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n`);
    for (let offset = 0; offset < request.length;) offset += await tls.write(request.subarray(offset));
    const chunks: Uint8Array[] = []; let total = 0; let header = new Uint8Array(0); let headerEnd = -1;
    while (true) {
      const buffer = new Uint8Array(65536); const count = await Promise.race([tls.read(buffer), new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(Error("SOURCE_TIMEOUT")), { once: true }))]);
      if (count === null) break;
      const part = buffer.slice(0, count); chunks.push(part); total += part.length;
      if (headerEnd < 0) {
        const next = new Uint8Array(header.length + part.length); next.set(header); next.set(part, header.length); header = next;
        for (let i = 0; i <= header.length - 4; i++) if (header[i] === 13 && header[i + 1] === 10 && header[i + 2] === 13 && header[i + 3] === 10) { headerEnd = i + 4; break; }
        if (header.length > 32768) throw Error("SOURCE_HEADERS_TOO_LARGE");
      }
      if (headerEnd >= 0 && total - headerEnd > 8 * 1024 * 1024 + 1) throw Error("SOURCE_TOO_LARGE");
    }
    if (headerEnd < 0) throw Error("SOURCE_HTTP_INVALID");
    const raw = new Uint8Array(total); let offset = 0; for (const chunk of chunks) { raw.set(chunk, offset); offset += chunk.length; }
    const lines = new TextDecoder().decode(raw.subarray(0, headerEnd - 4)).split("\r\n");
    const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(lines.shift() ?? "")?.[1] ?? 0);
    const headers: Record<string, string> = {};
    for (const line of lines) { const colon = line.indexOf(":"); if (colon > 0) headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim(); }
    if ([301, 302, 303, 307, 308].includes(status)) return { location: headers.location };
    if (status !== 200) throw Error(`SOURCE_HTTP_${status}`);
    const mime = (headers["content-type"] ?? "").split(";", 1)[0].trim().toLowerCase();
    if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) throw Error("SOURCE_MIME_INVALID");
    let body = raw.subarray(headerEnd);
    if (headers["transfer-encoding"]?.toLowerCase() === "chunked") {
      const parts: Uint8Array[] = []; let position = 0; let size = 0;
      while (position < body.length) {
        const end = body.indexOf(13, position); if (end < 0 || body[end + 1] !== 10) throw Error("SOURCE_HTTP_INVALID");
        const length = Number.parseInt(new TextDecoder().decode(body.subarray(position, end)).split(";", 1)[0], 16); if (!Number.isFinite(length) || length < 0) throw Error("SOURCE_HTTP_INVALID");
        position = end + 2; if (length === 0) break;
        if (length > 8 * 1024 * 1024 - size || position + length + 2 > body.length || body[position + length] !== 13 || body[position + length + 1] !== 10) throw Error("SOURCE_TOO_LARGE");
        parts.push(body.subarray(position, position + length)); size += length; position += length + 2;
      }
      body = new Uint8Array(size); let bodyOffset = 0; for (const part of parts) { body.set(part, bodyOffset); bodyOffset += part.length; }
    } else if (headers["content-length"] && Number(headers["content-length"]) !== body.length) throw Error("SOURCE_HTTP_INVALID");
    return { bytes: body, mime };
  } finally { try { connection?.close(); } catch { /* already closed */ } }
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
    const address = await resolvePublic(current, signal);
    const response = await fetchPinned(current, address, signal);
    if (response.location) { if (!response.location || hop === 4) throw Error("SOURCE_REDIRECT_INVALID"); current = sourceUrl(new URL(response.location, current).href); continue; }
    const { bytes, mime } = response;
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw Error("SOURCE_TOO_LARGE");
    verifySourceSignature(bytes, mime); return { bytes, mime, finalUrl: current.href };
  }
  throw Error("SOURCE_REDIRECT_LIMIT");
}
