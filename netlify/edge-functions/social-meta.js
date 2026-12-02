const contractPattern = /^[A-Za-z0-9._=-]{8,128}$/;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function setMeta(html, key, value, attribute = "property") {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tagPattern = new RegExp(`<meta\\b(?=[^>]*\\b${attribute}=["']${escapedKey}["'])[^>]*>`, "i");
  const tag = `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
  return tagPattern.test(html)
    ? html.replace(tagPattern, tag)
    : html.replace("</head>", `  ${tag}\n</head>`);
}

async function findToken(contract) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(contract)}`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;
    const data = await response.json();
    const sameAddress = (address) => /^0x/i.test(contract)
      ? address?.toLowerCase() === contract.toLowerCase()
      : address === contract;
    const pair = (data.pairs ?? [])
      .filter((item) => sameAddress(item.baseToken?.address) || sameAddress(item.quoteToken?.address))
      .sort((left, right) => (right.liquidity?.usd ?? 0) - (left.liquidity?.usd ?? 0))[0];
    if (!pair) return null;
    const token = sameAddress(pair.baseToken?.address) ? pair.baseToken : pair.quoteToken;
    return {
      name: String(token.name || "Token").slice(0, 60),
      symbol: String(token.symbol || "TOKEN").replace(/[^a-zA-Z0-9]/g, "").slice(0, 15).toUpperCase() || "TOKEN",
    };
  } catch (error) {
    if (error.name !== "AbortError") console.error("Could not load token metadata for social preview:", error);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default async (request, context) => {
  const response = await context.next();
  const url = new URL(request.url);
  const contract = url.searchParams.get("contract")?.trim() ?? "";
  if (!contract || !contractPattern.test(contract) || !response.headers.get("content-type")?.includes("text/html")) {
    return response;
  }

  const token = await findToken(contract);
  const title = "Token dashboard — Hold & Earn";
  const description = token
    ? `Check your estimated $${token.symbol} reward allocation.`
    : "Check your estimated token reward allocation.";
  const canonicalUrl = new URL("/", url.origin);
  canonicalUrl.searchParams.set("contract", contract);
  const shareId = url.searchParams.get("share");
  if (shareId) canonicalUrl.searchParams.set("share", shareId);
  const imageUrl = new URL("/og-image", url.origin);
  imageUrl.searchParams.set("contract", contract);
  if (shareId) imageUrl.searchParams.set("share", shareId);

  let html = await response.text();
  html = setMeta(html, "og:title", title);
  html = setMeta(html, "og:description", description);
  html = setMeta(html, "og:url", canonicalUrl.href);
  html = setMeta(html, "twitter:title", title, "name");
  html = setMeta(html, "twitter:description", description, "name");
  html = setMeta(html, "description", description, "name");
  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`);

  html = setMeta(html, "og:image", imageUrl.href);
  html = setMeta(html, "og:image:secure_url", imageUrl.href);
  html = setMeta(html, "og:image:type", "image/png");
  html = setMeta(html, "og:image:width", "1200");
  html = setMeta(html, "og:image:height", "630");
  html = setMeta(html, "twitter:image", imageUrl.href, "name");

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  headers.set("cache-control", "public, max-age=0, s-maxage=300");
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
};
