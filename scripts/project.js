const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const contract = (params.get("contract") ?? "").trim();
const addressPattern = /^[A-Za-z0-9._=-]{8,128}$/;
const solanaAddress = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const evmAddress = /^0x[a-fA-F0-9]{40}$/;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 8 });
let customName = "";
let currentChain = "";

function setStatus(message, isError = false) {
  const status = $("#page-status");
  status.textContent = message;
  status.style.color = isError ? "#f4a8a8" : "#96a099";
}

function formatCurrency(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))
    ? money.format(Number(value))
    : "—";
}

function shortAddress(address) {
  return `${address.slice(0, 6)}…${address.slice(-5)}`;
}

function setTokenIdentity(name, symbol, image) {
  const displayName = name || "Token";
  $("#token-name").textContent = displayName;
  document.title = `${displayName} — Token project`;
  $("#token-symbol").textContent = symbol ? `$${symbol}` : "Token";
  $("#token-badge").textContent = (symbol || name || "?").slice(0, 1).toUpperCase();
  if (image) {
    const badge = $("#token-badge");
    const logo = document.createElement("img");
    logo.src = image;
    logo.alt = "";
    logo.addEventListener("error", () => logo.remove(), { once: true });
    Object.assign(logo.style, { width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" });
    badge.replaceChildren(logo);
  }
}

async function loadMarket() {
  const response = await fetch(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(contract)}`);
  if (!response.ok) throw new Error("Market data is currently unavailable.");
  const data = await response.json();
  const addressMatches = (address) => {
    if (typeof address !== "string") return false;
    const base58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
    return base58.test(address) && base58.test(contract)
      ? address === contract
      : address.toLowerCase() === contract.toLowerCase();
  };
  const pair = (data.pairs ?? [])
    .filter((item) => addressMatches(item.baseToken?.address) || addressMatches(item.quoteToken?.address))
    .sort((left, right) => (right.liquidity?.usd ?? 0) - (left.liquidity?.usd ?? 0))[0];
  if (!pair) {
    setTokenIdentity("Token", "", "");
    $("#pair-label").textContent = "No indexed market pair";
    $("#holder-source").textContent = "Unavailable";
    $("#holder-status").textContent = "No matching market was found; holder data is unavailable.";
    throw new Error("No matching Dexscreener market was found. Check the address and network.");
  }
  currentChain = pair.chainId || "";
  $("#wallet-button").disabled = false;
  const isBaseToken = addressMatches(pair.baseToken?.address);
  const token = isBaseToken ? pair.baseToken : pair.quoteToken;
  const quotePrice = Number(pair.priceNative);
  const tokenPrice = isBaseToken
    ? pair.priceUsd
    : Number.isFinite(quotePrice) && quotePrice > 0
      ? Number(pair.priceUsd) / quotePrice
      : null;
  setTokenIdentity(customName || token?.name, token?.symbol, isBaseToken ? pair.info?.imageUrl : "");
  $("#chain-label").textContent = `${currentChain || "Token"} · MARKET DATA`;
  $(".chain-chip").textContent = currentChain || "Unknown network";
  $("#price").textContent = formatCurrency(tokenPrice);
  $("#market-cap").textContent = isBaseToken && pair.fdv ? formatCurrency(pair.fdv) : "—";
  $("#liquidity").textContent = pair.liquidity?.usd ? formatCurrency(pair.liquidity.usd) : "—";
  $("#pair-label").textContent = `${pair.dexId || "Market"} · ${pair.baseToken.symbol}/${pair.quoteToken.symbol}`;
  $("#explorer-link").href = pair.url || `https://dexscreener.com/${encodeURIComponent(currentChain)}`;
  $("#explorer-link").textContent = "View on Dexscreener ↗";
  if (Number.isFinite(Number(pair.priceChange?.h24))) {
    const baseChange = Number(pair.priceChange.h24);
    const change = isBaseToken ? baseChange : (1 / (1 + baseChange / 100) - 1) * 100;
    $("#price-change").textContent = `${change > 0 ? "+" : ""}${change.toFixed(2)}% over 24h`;
    $("#price-change").style.color = change >= 0 ? "#86efac" : "#fca5a5";
  }
}

async function loadHolders() {
  if (currentChain !== "solana" || !solanaAddress.test(contract)) {
    $("#holder-source").textContent = "Not available";
    $("#holder-status").textContent = "Holder leaderboard data is currently supported for Solana tokens.";
    $("#holder-description").textContent = "On-chain holder data is currently available for Solana tokens only.";
    $("#supply-note").textContent = "On-chain supply is currently supported for Solana tokens.";
    return;
  }
  const response = await fetch(`/.netlify/functions/holders?contract=${encodeURIComponent(contract)}`);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Holder data is unavailable.");
  $("#supply").textContent = result.supply ? Number(result.supply).toLocaleString("en-US", { maximumFractionDigits: 4 }) : "—";
  const rows = $("#holder-rows");
  rows.replaceChildren(...result.holders.map((holder, index) => {
    const row = document.createElement("tr");
    const rank = document.createElement("td");
    rank.textContent = String(index + 1).padStart(2, "0");
    const address = document.createElement("td");
    const link = document.createElement("a");
    link.className = "wallet-link";
    link.href = `https://solscan.io/account/${encodeURIComponent(holder.address)}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = shortAddress(holder.address);
    link.title = holder.address;
    address.append(link);
    const amount = document.createElement("td");
    amount.textContent = Number(holder.amount).toLocaleString("en-US", { maximumFractionDigits: 4 });
    row.append(rank, address, amount);
    return row;
  }));
  $("#holder-status").textContent = result.holders.length
    ? `Showing ${result.holders.length} largest holder wallets.`
    : "No holder accounts were returned for this mint.";
  $("#holder-updated").textContent = `Updated ${new Date(result.updatedAt).toLocaleTimeString()}.`;
}

async function loadRewards() {
  const response = await fetch(`/.netlify/functions/tokens?contract=${encodeURIComponent(contract)}`);
  if (response.status === 404) return;
  if (!response.ok) throw new Error("Reward program details could not be loaded.");
  const program = await response.json();
  customName = program.name || "";
  if (customName) $("#token-name").textContent = customName;
  $("#reward-pool").textContent = program.rewardPool || "Not configured";
  if (program.rewardEndsAt) {
    const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(program.rewardEndsAt)
      ? `${program.rewardEndsAt}T12:00:00`
      : program.rewardEndsAt;
    $("#reward-ends").textContent = new Date(dateValue).toLocaleDateString();
  }
}

async function connectReadOnly() {
  try {
    let address = "";
    if (currentChain === "solana" && window.solana?.connect) {
      const result = await window.solana.connect();
      address = result.publicKey?.toString() || window.solana.publicKey?.toString() || "";
    } else if (evmAddress.test(contract) && currentChain !== "solana" && window.ethereum?.request) {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      address = accounts[0] || "";
    } else {
      setStatus("No compatible wallet was detected. Public token data remains available.");
      return;
    }
    if (address) {
      $("#wallet-button").textContent = shortAddress(address);
      setStatus(`Connected ${shortAddress(address)}. No signature or transaction was requested.`);
    }
  } catch (error) {
    setStatus(error.message || "Wallet connection was cancelled.", true);
  }
}

$("#wallet-button").addEventListener("click", connectReadOnly);
$("#share-button").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    const toast = $("#toast");
    toast.textContent = "Share link copied.";
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 2200);
  } catch {
    setStatus("Could not access the clipboard. Copy the page URL from your browser.");
  }
});

$("#contract-address").textContent = contract || "No mint address provided";
$("#wallet-button").disabled = true;
if (!addressPattern.test(contract)) {
  setStatus("Invalid or missing token address. Generate a page from the admin panel.", true);
  $("#token-name").textContent = "Token page not found";
  $("#holder-status").textContent = "A valid token address is required.";
} else {
  const market = loadMarket();
  Promise.allSettled([
    market.then(() => loadHolders()),
    loadRewards(),
  ]).then((results) => {
    const errors = results.filter((result) => result.status === "rejected");
    if (errors.length) {
      if ($("#holder-status").textContent === "Loading holders…") {
        $("#holder-source").textContent = "Unavailable";
        $("#holder-status").textContent = "Market lookup failed; holder data is unavailable.";
      }
      setStatus(errors.map((result) => result.reason.message).join(" "));
    }
  });
}
