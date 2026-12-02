const $ = (selector) => document.querySelector(selector);
const keyInput = $("#admin-key");
const tokenList = $("#token-list");
const status = $("#form-status");
let renderedTokens = [];

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

const pumpIntroductions = [
  "Time to check your rewards, family! See your $TICKER allocation on pump fun 👀",
  "The $TICKER community is checking estimated rewards on pump fun",
  "See what your $TICKER holding could mean for your estimated allocation",
  "Don't miss your $TICKER allocation check on pump fun",
  "Check your estimated $TICKER rewards on pump fun",
  "Your $TICKER holding history may matter — check your estimated allocation",
  "Take a look at your estimated $TICKER reward allocation",
  "Checking your $TICKER allocation is just a click away",
];

const pumpShortIntroductions = [
  "Check your estimated $TICKER allocation on pump fun!",
  "See your $TICKER reward estimate now!",
  "Your $TICKER holdings could count — check your allocation!",
  "Review your estimated $TICKER rewards on pump fun!",
  "See what your $TICKER holding history may qualify for!",
  "Check your wallet's estimated $TICKER allocation!",
  "Your $TICKER reward estimate is ready to check!",
  "Check your $TICKER allocation 🔥",
];

const pumpBodies = [
  "Review your eligible token holdings and history to see an estimated $TICKER allocation. 👑",
  "Your estimated reward is based on eligible holdings and holding history. Check your allocation for $TICKER.",
  "Curious about your $TICKER rewards? Use the allocation page to review your estimate.",
  "Check your wallet for an estimated $TICKER allocation based on eligible holding activity.",
  "Your holding history may affect your estimated $TICKER rewards. Check your allocation.",
  "See your estimated $TICKER allocation and review the project reward details.",
  "Eligible holdings may contribute to an estimated $TICKER reward. Check your allocation.",
  "Take a moment to review your wallet's estimated $TICKER reward allocation.",
];

const pumpCTAs = [
  "Check your estimated allocation:",
  "View your reward estimate:",
  "Check eligible holdings ⤵️",
  "Review your $TICKER allocation:",
  "See your estimated rewards ⬇️",
];

const pumpTags = [
  "Solana", "Meme", "Crypto", "Gems", "Altcoin", "BullRun", "100x", "SolanaGems",
  "Base", "Binance", "Memecoins", "CryptoCommunity", "DeFi", "SolanaSeason",
  "FOMO", "Web3", "Moonshot", "WhaleAlert", "Bullish", "Altcoins", "PumpFun",
  "Pump", "Trending", "Gem",
];

const pumpRockets = ["🚀", "🔥", "💎", "🌕", "📈", "⚡", "👑", "👀", "💥", "🚀🔥"];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickRandomTags(count) {
  const shuffled = [...pumpTags].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}

function buildPumpPost(symbol, contract, projectUrl) {
  const ticker = `$${symbol}`;
  const isShort = Math.random() < 0.5;
  const tags = pickRandomTags(isShort ? 2 : 3).map((t) => `#${t}`).join(" ");
  const hashtags = `#${symbol} ${tags}`;
  const cta = pickRandom(pumpCTAs).replace(/\$TICKER/g, ticker);
  const rocket = pickRandom(pumpRockets);

  if (isShort) {
    const intro = pickRandom(pumpShortIntroductions)
      .replace(/\$TICKER/g, ticker) + " " + rocket;
    return `${intro}\n\nCA: ${contract}\n\n${hashtags}\n\n${cta}\n${projectUrl}`;
  }

  const intro = pickRandom(pumpIntroductions)
    .replace(/\$TICKER/g, ticker) + " " + rocket;
  let body = pickRandom(pumpBodies).replace(/\$TICKER/g, ticker);
  if (!/[\u{1F680}-\u{1F6FF}\u{1F300}-\u{1F5FF}\u{1F900}-\u{1F9FF}]/u.test(body)) {
    body += " " + rocket;
  }
  return `${intro}\n\n${body}\n\nCA: ${contract}\n\n${hashtags}\n\n${cta}\n${projectUrl}`;
}

function renderTokens(tokens) {
  renderedTokens = [...tokens].sort((left, right) => {
    const leftUpdated = Date.parse(left.updatedAt || left.createdAt || "") || 0;
    const rightUpdated = Date.parse(right.updatedAt || right.createdAt || "") || 0;
    return rightUpdated - leftUpdated;
  });
  $("#token-count").textContent = String(renderedTokens.length).padStart(2, "0");
  if (!renderedTokens.length) {
    tokenList.innerHTML = '<p class="empty-state">No token pages yet. Import a token address above to publish the first one.</p>';
    return;
  }
  tokenList.replaceChildren(...renderedTokens.map((token) => {
    const card = document.createElement("article");
    card.className = "token-card";
    const main = document.createElement("div");
    main.className = "token-main";
    const name = document.createElement("div");
    name.className = "token-name";
    name.textContent = token.name || (/^0x/i.test(token.contract) ? "EVM token" : "Solana token");
    const address = document.createElement("div");
    address.className = "token-address";
    address.textContent = token.contract;
    main.append(name, address);
    const actions = document.createElement("div");
    actions.className = "token-actions";
    const share = document.createElement("a");
    share.href = new URL(`./?contract=${encodeURIComponent(token.contract)}`, window.location.href).href;
    share.target = "_blank";
    share.rel = "noopener";
    share.textContent = "Open page ↗";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy URL";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(new URL(share.href).href);
        showToast("Project URL copied.");
      } catch {
        showToast("Clipboard access is unavailable in this browser.");
      }
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", async () => {
      if (!window.confirm(`Remove the page for ${token.contract}?`)) return;
      try {
        await api(`?contract=${encodeURIComponent(token.contract)}`, { method: "DELETE" });
        const updated = await api("");
        renderTokens(updated.tokens ?? []);
        showStatus("Token page removed.");
      } catch (error) {
        showStatus(error.message, true);
      }
    });
    actions.append(share, copy, remove);

    const postPanel = document.createElement("section");
    postPanel.className = "token-post";
    const postHeading = document.createElement("div");
    postHeading.className = "token-post-heading";
    const postTitle = document.createElement("strong");
    postTitle.textContent = "Generated X post";
    const postStatus = document.createElement("span");
    postStatus.textContent = "Generating from Dexscreener…";
    postHeading.append(postTitle, postStatus);
    const postText = document.createElement("textarea");
    postText.readOnly = true;
    postText.rows = 7;
    postText.setAttribute("aria-label", `Generated X post for ${token.contract}`);
    const postActions = document.createElement("div");
    postActions.className = "token-post-actions";
    const regenerate = document.createElement("button");
    regenerate.type = "button";
    regenerate.textContent = "Regenerate post";
    const copyPost = document.createElement("button");
    copyPost.type = "button";
    copyPost.textContent = "Copy post";
    copyPost.disabled = true;
    copyPost.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(postText.value);
        showToast("X post copied.");
      } catch {
        showToast("Clipboard access is unavailable in this browser.");
      }
    });
    postActions.append(regenerate, copyPost);
    postPanel.append(postHeading, postText, postActions);
    regenerate.addEventListener("click", () => void generateTokenPost(token, share.href, postText, postStatus, copyPost, regenerate));
    card.append(main, actions, postPanel);
    void generateTokenPost(token, share.href, postText, postStatus, copyPost, regenerate);
    return card;
  }));
}

function mergeTokens(...tokenLists) {
  const tokensByContract = new Map();
  for (const token of tokenLists.flat()) {
    const key = /^0x/i.test(token.contract) ? token.contract.toLowerCase() : token.contract;
    tokensByContract.set(key, token);
  }
  return [...tokensByContract.values()];
}

async function generateTokenPost(token, pageUrl, output, message, copyButton, generateButton) {
  generateButton.disabled = true;
  copyButton.disabled = true;
  const shareUrl = new URL(pageUrl);
  shareUrl.searchParams.set("share", `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
  const projectUrl = shareUrl.href;
  const contract = token.contract;

  // Fallback post: rewards and allocation copy is ready while ticker metadata loads.
  output.value = `Check your estimated allocation on pump fun! 🚀\n\nReview eligible holdings and holding history for a $TOKEN reward estimate.\n\nCA: ${contract}\n\n#Crypto #Token\n\nCheck your allocation:\n${projectUrl}`;
  message.textContent = "Post ready; looking up the market ticker…";
  copyButton.disabled = false;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8_000);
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
    if (!pair) throw new Error("No matching Dexscreener market was found.");
    const tokenInfo = sameAddress(pair.baseToken?.address) ? pair.baseToken : pair.quoteToken;
    const symbol = String(tokenInfo.symbol || "TOKEN").replace(/[^a-zA-Z0-9]/g, "").slice(0, 15).toUpperCase() || "TOKEN";
    output.value = buildPumpPost(symbol, contract, projectUrl);
    message.textContent = "Post ready. Review it, then copy to share on X.";
  } catch (error) {
    console.error(`Could not generate a Dexscreener post for ${contract}:`, error);
    message.textContent = "Post ready with the contract and project link; market ticker unavailable.";
  } finally {
    window.clearTimeout(timeoutId);
    copyButton.disabled = false;
    generateButton.disabled = false;
  }
}

function safeHeaderValue(value) {
  return String(value).replace(/[^\x00-\xFF]/g, "");
}

async function api(path, options = {}) {
  const response = await fetch(`/.netlify/functions/tokens${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${safeHeaderValue(keyInput.value)}`,
      ...options.headers,
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2400);
}

function parseActivity(value) {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 20) throw new Error("Provide no more than 20 reward activity entries.");
  return lines.map((line) => {
    const [wallet, amount, time, ...extra] = line.split(",").map((part) => part.trim());
    if (extra.length || !wallet || !amount || !time) {
      throw new Error(`Use wallet address,amount,time for reward activity: ${line}`);
    }
    if (!/^\d+(?:\.\d+)?$/.test(amount.replaceAll(",", ""))) {
      throw new Error(`Reward amount must be numeric: ${line}`);
    }
    return { wallet, amount: amount.replaceAll(",", ""), time };
  });
}

function parseLines(value, defaultPool, defaultDistributed, defaultEnd, rewardActivity) {
  const rewardPool = defaultPool.replaceAll(",", "");
  const rewardDistributed = defaultDistributed.replaceAll(",", "");
  if (rewardPool && !/^\d+(?:\.\d+)?$/.test(rewardPool)) {
    throw new Error("Initial reward pool must be numeric.");
  }
  if (rewardDistributed && !/^\d+(?:\.\d+)?$/.test(rewardDistributed)) {
    throw new Error("Distributed reward amount must be numeric.");
  }
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const comma = line.indexOf(",");
    const name = comma >= 0 ? line.slice(0, comma).trim() : "";
    const input = comma >= 0 ? line.slice(comma + 1).trim() : line;
    const contract = input.match(/0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}/)?.[0];
    if (!contract) throw new Error(`Could not find a token address in: ${line}`);
    return {
      contract,
      name,
      rewardPool,
      rewardDistributed,
      rewardEndsAt: defaultEnd,
      rewardActivity,
    };
  });
}

$("#load-tokens").addEventListener("click", async () => {
  if (!keyInput.value.trim()) {
    showStatus("Enter the admin key first.", true);
    keyInput.focus();
    return;
  }
  const button = $("#load-tokens");
  button.disabled = true;
  try {
    const result = await api("");
    renderTokens(result.tokens ?? []);
    showStatus(`${result.tokens?.length ?? 0} published page(s) loaded.`);
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});

$("#import-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showStatus("");
  let tokens;
  try {
    const activity = parseActivity($("#reward-activity").value);
    tokens = parseLines(
      $("#contracts").value,
      $("#reward-pool").value.trim(),
      $("#reward-distributed").value.trim(),
      $("#reward-ends").value,
      activity,
    );
  } catch (error) {
    showStatus(error.message, true);
    return;
  }
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const result = await api("", { method: "POST", body: JSON.stringify({ tokens }) });
    const savedTokens = result.tokens ?? [];
    renderTokens(mergeTokens(renderedTokens, savedTokens));
    $("#contracts").value = "";
    showStatus(`${savedTokens.length} page(s) generated. Copy a URL below to share it.`);
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});
