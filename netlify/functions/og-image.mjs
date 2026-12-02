import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { getStore } from "@netlify/blobs";

const contractPattern = /^[A-Za-z0-9._=-]{8,128}$/;
const localStorePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.local-data/tokens.json");
const fontPath = path.resolve(process.cwd(), "fonts/Geist-Variable.ttf");
const demoPool = 1_000_000;
const demoDistributed = 233_000;

function respond(status, message) {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function shortAmount(value) {
  if (!Number.isFinite(value)) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(value % 1_000_000_000 ? 1 : 0)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 ? 1 : 0)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value % 1_000 ? 1 : 0)}K`;
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

async function findToken(contract) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_000);
  try {
    const response = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(contract)}`,
      { signal: controller.signal },
    );
    if (!response.ok) throw new Error(`Dexscreener request failed (${response.status}).`);
    const data = await response.json();
    const sameAddress = (address) => /^0x/i.test(contract)
      ? address?.toLowerCase() === contract.toLowerCase()
      : address === contract;
    const pair = (data.pairs ?? [])
      .filter((item) => sameAddress(item.baseToken?.address) || sameAddress(item.quoteToken?.address))
      .sort((left, right) => (right.liquidity?.usd ?? 0) - (left.liquidity?.usd ?? 0))[0];
    if (!pair) return { name: "Token", symbol: "TOKEN", image: "" };
    const token = sameAddress(pair.baseToken?.address) ? pair.baseToken : pair.quoteToken;
    return {
      symbol: String(token.symbol || "TOKEN").replace(/[^a-zA-Z0-9]/g, "").slice(0, 15).toUpperCase() || "TOKEN",
      image: typeof pair.info?.imageUrl === "string" && pair.info.imageUrl.startsWith("https://")
        ? pair.info.imageUrl
        : "",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchLogo(imageUrl) {
  if (!imageUrl) return "";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3_000);
  try {
    const response = await fetch(imageUrl, { signal: controller.signal });
    const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (!response.ok || !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(contentType)) return "";
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (declaredLength > 1_500_000) return "";
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 1_500_000) return "";
    return `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch (error) {
    if (error.name !== "AbortError") console.error("Could not load token logo for social preview:", error);
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

async function loadProjectSettings(contract) {
  const key = `token:${/^0x/i.test(contract) ? contract.toLowerCase() : contract}`;
  if (process.env.PUMP_LOCAL_DEV === "1") {
    try {
      const tokens = JSON.parse(await readFile(localStorePath, "utf8"));
      return tokens[key] ?? null;
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }
  return getStore("pump-token-pages").get(key, { type: "json" });
}

function buildCard({ symbol, logo, total, distributed, isSample }) {
  const remaining = Math.max(total - distributed, 0);
  const percent = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0;
  const progressWidth = Math.round(518 * percent / 100);
  const displaySymbol = escapeXml(symbol);
  const logoContent = logo
    ? `<image href="${logo}" x="754" y="106" width="370" height="370" preserveAspectRatio="xMidYMid slice" clip-path="url(#tokenClip)"/>`
    : `<text x="939" y="307" text-anchor="middle" dominant-baseline="middle" fill="#08100b" font-size="94" font-weight="800" font-family="Geist">${escapeXml(symbol.slice(0, 3))}</text>`;
  const sampleLabel = isSample
    ? `<text x="70" y="590" fill="#a5b4aa" font-size="13" font-family="Geist">SAMPLE PREVIEW</text>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0b1710"/><stop offset="1" stop-color="#080c0a"/></linearGradient>
      <linearGradient id="green" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#86efac"/><stop offset="1" stop-color="#76e9a1"/></linearGradient>
      <pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M36 0H0V36" fill="none" stroke="#a3c7ae" stroke-opacity=".055" stroke-width="1"/></pattern>
      <filter id="blur"><feGaussianBlur stdDeviation="13"/></filter>
      <clipPath id="cardClip"><rect x="4" y="4" width="1192" height="622" rx="30"/></clipPath>
      <clipPath id="tokenClip"><circle cx="939" cy="291" r="177"/></clipPath>
    </defs>
    <g clip-path="url(#cardClip)">
      <rect width="1200" height="630" fill="url(#bg)"/>
      <rect width="1200" height="630" fill="url(#grid)"/>
      <circle cx="40" cy="30" r="38" fill="#45d790" opacity=".32" filter="url(#blur)"/>
      <circle cx="1140" cy="36" r="36" fill="#45d790" opacity=".4" filter="url(#blur)"/>
      <circle cx="1180" cy="480" r="38" fill="#45d790" opacity=".28" filter="url(#blur)"/>
      <rect x="4" y="4" width="1192" height="622" rx="30" fill="none" stroke="#34443a" stroke-width="2"/>
      <rect x="68" y="48" width="21" height="21" rx="7" fill="#86efac" transform="rotate(-43 78 58)"/>
      <rect x="77" y="39" width="21" height="21" rx="7" fill="#f3fff7" transform="rotate(-43 87 49)"/>
      <text x="108" y="66" fill="#f5f7f5" font-size="29" font-weight="700" font-family="Geist">Pump.Fun</text>
      <rect x="63" y="95" width="322" height="44" rx="12" fill="#101a14" stroke="#80eaaa" stroke-width="1.5"/>
      <ellipse cx="92" cy="117" rx="14" ry="6" fill="none" stroke="#86efac" stroke-width="2"/>
      <path d="M78 117v13c0 3 6 6 14 6s14-3 14-6v-13M78 123c0 3 6 6 14 6s14-3 14-6" fill="none" stroke="#86efac" stroke-width="2"/>
      <text x="123" y="125" fill="#e9f2ec" font-size="20" font-weight="700" font-family="Geist">HOLDING REWARDS</text>
      <text x="64" y="264" fill="#ffffff" font-size="69" font-weight="800" letter-spacing="-2" font-family="Geist">HOLD &amp; EARN</text>
      <text x="64" y="343" fill="#86efac" font-size="57" font-weight="800" letter-spacing="-1" font-family="Geist">$${displaySymbol}</text>
      <text x="66" y="389" fill="#c6cec8" font-size="18" font-family="Geist">REWARD POOL</text>
      <text x="587" y="389" text-anchor="end" fill="#f2f5f3" font-size="22" font-weight="700" font-family="Geist">${escapeXml(shortAmount(total))}</text>
      <rect x="65" y="406" width="520" height="15" rx="8" fill="#313b34" stroke="#526058" stroke-width="1"/>
      <rect x="66" y="407" width="${Math.min(progressWidth, 518)}" height="13" rx="7" fill="url(#green)"/>
      <text x="588" y="449" text-anchor="end" fill="#d2d8d4" font-size="19" font-family="Geist">${percent.toFixed(1)}%</text>
      <rect x="63" y="464" width="526" height="111" rx="17" fill="#111914" stroke="#63736a" stroke-width="1.5"/>
      <ellipse cx="112" cy="502" rx="23" ry="10" fill="none" stroke="#f0f6f2" stroke-width="4"/>
      <path d="M89 502v47c0 6 10 11 23 11s23-5 23-11v-47M89 516c0 6 10 11 23 11s23-5 23-11M89 531c0 6 10 11 23 11s23-5 23-11" fill="none" stroke="#f0f6f2" stroke-width="4"/>
      <circle cx="159" cy="545" r="18" fill="#11231a" stroke="#86efac" stroke-width="3"/>
      <path d="M159 535v20M149 545h20" stroke="#86efac" stroke-width="3"/>
      <path d="M187 482v75" stroke="#64736a" stroke-width="2"/>
      <text x="211" y="512" fill="#f1f5f2" font-size="24" font-weight="700" font-family="Geist">EARN REWARDS</text>
      <text x="211" y="542" fill="#f1f5f2" font-size="22" font-family="Geist">FOR HOLDING TOKEN</text>
      ${sampleLabel}
      <circle cx="939" cy="291" r="188" fill="#0b1510" stroke="#86efac" stroke-width="5"/>
      <circle cx="939" cy="291" r="178" fill="#17231c"/>
      ${logoContent}
      <rect x="700" y="496" width="444" height="84" rx="42" fill="url(#green)"/>
      <text x="911" y="550" text-anchor="middle" fill="#06100a" font-size="29" font-weight="800" font-family="Geist">CLAIM REWARD</text>
      <circle cx="1096" cy="538" r="28" fill="#07110b"/>
      <path d="M1083 538h24m-10-10 10 10-10 10" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="64" y="612" fill="#b9c3bc" font-size="17" font-family="Geist">Token dashboard — Hold &amp; Earn</text>
    </g>
  </svg>`;
}

export default async (request) => {
  const url = new URL(request.url);
  const contract = url.searchParams.get("contract")?.trim() ?? "";
  if (!contract || !contractPattern.test(contract)) return respond(400, "A valid token contract is required.");

  try {
    const [token, settings] = await Promise.all([
      findToken(contract),
      loadProjectSettings(contract),
    ]);
    const configuredPool = Number(String(settings?.rewardPool ?? "").replaceAll(",", ""));
    const configuredDistributed = Number(String(settings?.rewardDistributed ?? "").replaceAll(",", ""));
    const hasPool = Number.isFinite(configuredPool) && configuredPool > 0;
    const total = hasPool ? configuredPool : demoPool;
    const distributed = hasPool && Number.isFinite(configuredDistributed) ? configuredDistributed : demoDistributed;
    const logo = await fetchLogo(token.image);
    const svg = buildCard({
      symbol: token.symbol,
      logo,
      total,
      distributed,
      isSample: !hasPool,
    });
    const png = new Resvg(svg, {
      fitTo: { mode: "width", value: 1200 },
      font: {
        fontFiles: [fontPath],
        loadSystemFonts: false,
        defaultFontFamily: "Geist",
      },
    }).render().asPng();
    return new Response(png, {
      status: 200,
      headers: {
        "content-type": "image/png",
        "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Could not generate token social image:", error);
    return respond(502, "Unable to generate the token preview image.");
  }
};
