(() => {
  const searchParams = new URLSearchParams(location.search);
  const contract = searchParams.get("contract")?.trim() || "";
  const isDemoMode = Boolean(contract) && searchParams.get("demo") !== "0";
  const demoInitialPool = 10_000_000;
  const demoInitialDistributed = 3_710_132.27;
  const demoDuration = 5 * 24 * 60 * 60 * 1000;
  const solanaAddress = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(contract);
  const evmAddress = /^0x[a-fA-F0-9]{40}$/.test(contract);
  const settings = {
    name: "",
    rewardPool: "",
    rewardDistributed: "",
    rewardEndsAt: "",
    rewardActivity: [],
  };
  let tokenNameElement;
  let projectSettingsSnapshot = "";
  let refreshFailureReported = false;
  let countdownTimer;
  let demoActivity = [];
  let demoEndsAt = Date.now() + demoDuration;
  let walletCheckInProgress = false;
  let selectedWalletNetwork = "";
  let demoPoolBase = isDemoMode
    ? {
      remainingCents: Math.round((demoInitialPool - demoInitialDistributed) * 100),
      distributedCents: Math.round(demoInitialDistributed * 100),
    }
    : null;

  const setText = (element, value) => {
    if (element && element.textContent !== value) element.textContent = value;
  };
  const compactAddress = (address) => `${address.slice(0, 8)}…${address.slice(-6)}`;
  const demoAllocationForWallet = (address) => {
    const normalized = address.startsWith("0x") ? address.toLowerCase() : address;
    let hash = 2_166_136_261;
    for (let index = 0; index < normalized.length; index += 1) {
      hash = Math.imul(hash ^ normalized.charCodeAt(index), 16_777_619) >>> 0;
    }
    return Math.round((70_000 + (hash / 0xffffffff) * 729_672.68) * 100) / 100;
  };
  const setLastTextNode = (element, value) => {
    const textNode = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
    if (textNode) textNode.textContent = ` ${value}`;
    else element.append(document.createTextNode(` ${value}`));
  };
  const parseAmount = (value) => {
    const match = String(value).replaceAll(",", "").match(/^\s*(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const amount = Number(match[1]);
    return Number.isFinite(amount) ? amount : null;
  };
  const formatAmount = (value, minimumFractionDigits = 2) => value.toLocaleString("en-US", {
    minimumFractionDigits,
    maximumFractionDigits: 6,
  });

  function showMessage(message) {
    const toast = document.querySelector("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 3500);
  }

  function createDemoEvent() {
    const characters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let id = "";
    for (let index = 0; index < 44; index += 1) {
      id += characters[Math.floor(Math.random() * characters.length)];
    }
    return {
      wallet: id,
      amount: (150_000 + Math.random() * 650_000).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      time: "now",
    };
  }

  function seedDemoActivity() {
    demoActivity = Array.from({ length: 8 }, createDemoEvent);
  }

  function addDemoActivity() {
    if (!isDemoMode) return;
    demoActivity = [createDemoEvent(), ...demoActivity].slice(0, 8);
    renderRewardActivity();
  }

  function createWalletAvatar(wallet) {
    let hash = 2166136261;
    for (const character of wallet) {
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    }
    const seed = hash >>> 0;
    const characters = ["🐸", "🐱", "🐶", "🦊", "🐼", "🐵", "👽", "👻", "🐯", "🐻", "🐧", "🦁", "🐰", "🦄", "🐺", "🤖", "🐲", "🐹", "🦉", "🐙", "😎", "🐨", "🦋", "🐷"];
    const hue = seed % 360;
    const secondaryHue = (hue + 150 + ((seed >>> 8) % 60)) % 360;
    const circleX = 9 + ((seed >>> 16) % 45);
    const circleY = 7 + ((seed >>> 22) % 47);
    const character = characters[(seed >>> 4) % characters.length];
    const tag = (seed >>> 24).toString(36).slice(-2).toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue} 82% 58%)"/><stop offset="1" stop-color="hsl(${secondaryHue} 48% 18%)"/></linearGradient></defs><rect width="64" height="64" rx="32" fill="url(#bg)"/><circle cx="${circleX}" cy="${circleY}" r="13" fill="#fff" opacity=".2"/><text x="32" y="43" text-anchor="middle" font-size="36" font-family="Segoe UI Emoji,Apple Color Emoji,sans-serif">${character}</text><text x="49" y="57" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="8">${tag}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function renderRewardActivity() {
    const body = document.querySelector("#reward-body");
    if (!body) return;
    const activity = isDemoMode
      ? demoActivity
      : Array.isArray(settings.rewardActivity) ? settings.rewardActivity : [];
    if (!activity.length) {
      if (body.children.length === 1 && body.firstElementChild.dataset.statusRow === "true") return;
      const row = document.createElement("tr");
      row.dataset.statusRow = "true";
      const cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "No project-reported reward activity has been added.";
      row.append(cell);
      body.replaceChildren(row);
      return;
    }

    const symbol = document.querySelector("#token-symbol")?.textContent.replace(/^\$/, "") || "TOKEN";
    const chain = document.querySelector("#chain-pill")?.textContent.trim() || "Network";
    const network = chain === "Auto-detect" ? "Network" : chain[0].toUpperCase() + chain.slice(1);
    const rows = activity.map((event) => {
      const row = document.createElement("tr");
      const walletCell = document.createElement("td");
      const wallet = document.createElement("div");
      const avatar = document.createElement("img");
      const address = document.createElement("span");
      wallet.className = "wallet-cell";
      avatar.className = "wallet-avatar";
      avatar.alt = "Generated wallet avatar";
      avatar.src = createWalletAvatar(event.wallet);
      address.className = "wallet-address";
      address.textContent = event.wallet.length > 24 ? compactAddress(event.wallet) : event.wallet;
      address.title = event.wallet;
      wallet.append(avatar, address);
      walletCell.append(wallet);
      const amount = document.createElement("td");
      amount.className = "amount";
      amount.textContent = `${event.amount} `;
      const rewardToken = document.createElement("span");
      rewardToken.className = "reward-token";
      rewardToken.textContent = `$${symbol}`;
      amount.append(rewardToken);
      const networkCell = document.createElement("td");
      networkCell.textContent = network;
      const time = document.createElement("td");
      time.className = "time-cell";
      time.textContent = event.time;
      row.append(walletCell, amount, networkCell, time);
      return row;
    });
    body.replaceChildren(...rows);
  }

  function getRewardEndTime() {
    if (isDemoMode && !settings.rewardEndsAt) return demoEndsAt;
    const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(settings.rewardEndsAt);
    if (date) return new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3]), 23, 59, 59).getTime();
    const parsed = Date.parse(settings.rewardEndsAt);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function updateCountdown() {
    const endTime = getRewardEndTime();
    const remaining = endTime === null ? 0 : Math.max(0, Math.floor((endTime - Date.now()) / 1000));
    const days = endTime === null ? "—" : String(Math.floor(remaining / 86400)).padStart(2, "0");
    const hours = endTime === null ? "—" : String(Math.floor((remaining % 86400) / 3600)).padStart(2, "0");
    const minutes = endTime === null ? "—" : String(Math.floor((remaining % 3600) / 60)).padStart(2, "0");
    const seconds = endTime === null ? "—" : String(remaining % 60).padStart(2, "0");
    setText(document.querySelector("#pool-days"), days);
    setText(document.querySelector("#pool-hours"), hours);
    setText(document.querySelector("#pool-minutes"), minutes);
    setText(document.querySelector("#pool-seconds"), seconds);
  }

  function startCountdown() {
    window.clearInterval(countdownTimer);
    updateCountdown();
    if (getRewardEndTime() !== null) countdownTimer = window.setInterval(updateCountdown, 1000);
  }

  function renderRewardPool() {
    const configuredInitial = parseAmount(settings.rewardPool);
    const configuredDistributed = parseAmount(settings.rewardDistributed);
    const hasPool = configuredInitial !== null || isDemoMode;
    let initial = configuredInitial ?? (isDemoMode ? demoInitialPool : null);
    let distributed = configuredDistributed
      ?? (isDemoMode && configuredInitial === null ? demoInitialDistributed : 0);
    let remaining = hasPool && initial !== null ? Math.max(initial - distributed, 0) : null;

    if (isDemoMode && demoPoolBase) {
      distributed = demoPoolBase.distributedCents / 100;
      remaining = demoPoolBase.remainingCents / 100;
    }

    const poolLabel = document.querySelector(".pool-head .pool-label");
    if (poolLabel) {
      poolLabel.classList.toggle("demo", isDemoMode);
      setText(poolLabel, isDemoMode ? "Live updates · Reward distribution pool" : "Reward distribution pool");
    }
    setText(document.querySelector("#pool-remaining"), hasPool ? formatAmount(remaining) : "Not configured");
    setText(document.querySelector("#pool-distributed"), hasPool ? formatAmount(distributed) : "—");

    const track = document.querySelector(".pool-track");
    if (track) {
      track.hidden = false;
      track.style.display = "";
    }
    const progress = document.querySelector("#pool-progress");
    if (progress) {
      progress.style.width = hasPool && initial > 0
        ? `${Math.max(0, Math.min(100, (remaining / initial) * 100))}%`
        : "0%";
    }
    const countdown = document.querySelector(".countdown-wrap");
    if (countdown) {
      countdown.hidden = false;
      countdown.style.display = "";
    }
    const details = document.querySelectorAll(".pool-detail");
    if (details[0]) setText(details[0].querySelector("span"), "Distributed");
    if (details[1]) {
      setText(details[1].querySelector("span"), "Initial pool");
      setText(
        details[1].querySelector("strong"),
        hasPool ? formatAmount(initial, 0) : "Not configured",
      );
    }
  }

  function advanceDemoPool() {
    if (!isDemoMode || !demoPoolBase) return;
    const increaseCents = 1_000 + Math.floor(Math.random() * 9_001);
    demoPoolBase.remainingCents += increaseCents;
    demoPoolBase.distributedCents += increaseCents;
    renderRewardPool();
  }

  async function validateWalletAddress(input) {
    if (walletCheckInProgress) return;
    const value = input.value.trim();
    const error = document.querySelector("#field-error");
    const allocation = document.querySelector("#allocation");
    const verification = document.querySelector("#verification");
    const addressInput = document.querySelector("#wallet-address");
    const headerInput = document.querySelector("#header-wallet-address");
    const steps = verification?.querySelectorAll(".check-step");
    const complete = verification?.querySelector(".verification-complete");
    const solana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
    const evm = /^0x[a-fA-F0-9]{40}$/.test(value);

    if (allocation) {
      allocation.hidden = true;
      allocation.classList.remove("show");
      allocation.style.display = "none";
    }
    if (verification) {
      verification.hidden = true;
      verification.classList.remove("show");
      verification.style.display = "none";
    }
    if (!solana && !evm) {
      if (error) {
        error.setAttribute("role", "alert");
        error.style.color = "";
        error.textContent = "Enter a valid Solana or EVM wallet address.";
      }
      input.focus();
      return;
    }

    selectedWalletNetwork = solana ? "Solana" : "EVM";
    if (!isDemoMode) {
      if (error) {
        error.setAttribute("role", "status");
        error.style.color = "var(--muted)";
        error.textContent = "Sample allocation preview is disabled for this page.";
      }
      return;
    }
    if (!allocation || !verification || !steps || !complete) return;

    if (error) {
      error.setAttribute("role", "status");
      error.style.color = "var(--muted)";
      error.textContent = "";
    }

    walletCheckInProgress = true;
    const validateButton = document.querySelector("#check-allocation");
    if (validateButton) validateButton.disabled = true;
    if (addressInput) addressInput.disabled = true;
    if (headerInput) headerInput.disabled = true;

    allocation.hidden = true;
    allocation.style.display = "none";
    allocation.classList.remove("show");
    complete.classList.remove("show");
    complete.textContent = "Your allocation is ready";
    complete.style.color = "var(--green)";
    complete.setAttribute("aria-hidden", "true");
    const progressSteps = [
      "Checking wallet",
      "Wallet address detected",
      "Checking holding history",
      "Calculating reward eligibility",
      "Allocation calculated",
    ];
    steps.forEach((step, index) => {
      step.textContent = progressSteps[index] || "Checking wallet address";
      step.classList.remove("done");
    });
    verification.querySelector("h3").textContent = "Verifying eligibility";
    verification.hidden = false;
    verification.style.display = "flex";
    verification.style.opacity = "1";
    verification.style.visibility = "visible";
    verification.style.position = "absolute";
    verification.style.inset = "0";
    verification.style.overflow = "hidden";
    verification.classList.add("show");

    try {
      for (const step of steps) {
        await new Promise((resolve) => window.setTimeout(resolve, 400));
        step.classList.add("done");
      }
      complete.classList.add("show");
      complete.setAttribute("aria-hidden", "false");
      await new Promise((resolve) => window.setTimeout(resolve, 500));

      const symbol = document.querySelector("#token-symbol")?.textContent.replace(/^\$/, "") || "TOKEN";
      const amount = demoAllocationForWallet(value);
      document.querySelector("#allocation-kicker").textContent = "YOUR ALLOCATION";
      const allocationNumber = document.querySelector("#allocation-number");
      allocationNumber.textContent = "0.00";
      const allocationSymbol = document.querySelector("#allocation-symbol");
      allocationSymbol.textContent = `$${symbol}`;
      allocationSymbol.hidden = false;
      document.querySelector("#allocation .allocation-sub").textContent =
        "Estimated reward";
      document.querySelector("#allocation-chain").textContent = selectedWalletNetwork;
      document.querySelector("#allocation-wallet").textContent = `${value.slice(0, 6)}…${value.slice(-5)}`;
      document.querySelector("#allocation-wallet").title = value;
      const status = document.querySelector("#allocation-status");
      status.textContent = "Sample only";
      status.style.color = "var(--muted)";
      const demoNote = document.querySelector("#allocation-demo-note");
      if (demoNote) {
        demoNote.hidden = false;
        demoNote.textContent = "Sample data only · no real payouts";
      }

      verification.hidden = true;
      verification.style.display = "none";
      verification.classList.remove("show");
      allocation.hidden = false;
      allocation.style.display = "flex";
      allocation.style.opacity = "1";
      allocation.style.visibility = "visible";
      allocation.style.position = "absolute";
      allocation.style.inset = "0";
      allocation.style.transform = "scale(1)";
      allocation.style.overflowY = "auto";
      allocation.classList.add("show");

      const animationDuration = 600;
      const animationStart = performance.now();
      await new Promise((resolve) => {
        function animateAllocation(now) {
          const progress = Math.min((now - animationStart) / animationDuration, 1);
          allocationNumber.textContent = (amount * progress).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
          if (progress < 1) window.requestAnimationFrame(animateAllocation);
          else resolve();
        }
        window.requestAnimationFrame(animateAllocation);
      });
    } catch (renderError) {
      console.error("Could not render the allocation preview:", renderError);
      verification.hidden = true;
      verification.style.display = "none";
      verification.classList.remove("show");
      allocation.hidden = true;
      allocation.style.display = "none";
      allocation.classList.remove("show");
      if (error) {
        error.setAttribute("role", "status");
        error.style.color = "";
        error.textContent = "Could not load the sample allocation. Please try again.";
      }
    } finally {
      walletCheckInProgress = false;
      if (validateButton) validateButton.disabled = false;
      if (addressInput) addressInput.disabled = false;
      if (headerInput) headerInput.disabled = false;
    }
  }

  function applySafePresentation() {
    const heroTitle = document.querySelector(".hero-title");
    if (heroTitle && heroTitle.dataset.safeText !== "true") {
      heroTitle.replaceChildren(document.createTextNode("Hold tokens."), document.createElement("br"));
      const subtitle = document.createElement("span");
      subtitle.textContent = "Earn rewards.";
      heroTitle.append(subtitle);
      heroTitle.dataset.safeText = "true";
    }
    setText(
      document.querySelector(".lead"),
      "Check your estimated allocation based on eligible token holdings and holding history.",
    );

    const guides = document.querySelectorAll(".hero-guide span");
    ["Hold eligible tokens", "Check your allocation", "Public address only"].forEach((label, index) => {
      if (guides[index]) setLastTextNode(guides[index], label);
    });

    setText(document.querySelector('.mobile-menu a[href="#rewards"]'), "Live rewards ›");
    const liveBadge = document.querySelector("#rewards .live-badge");
    if (liveBadge) {
      liveBadge.classList.toggle("demo", isDemoMode);
      const indicator = liveBadge.querySelector("i");
      const label = [...liveBadge.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      const badgeText = isDemoMode ? " Live updates" : " Project-reported updates";
      if (label) label.textContent = badgeText;
      else if (indicator) indicator.after(document.createTextNode(badgeText));
      else setText(liveBadge, badgeText.trim());
    }
    const activityCaption = document.querySelector("#rewards .activity-caption");
    if (activityCaption) activityCaption.classList.toggle("demo-caption", isDemoMode);
    setText(
      activityCaption,
      isDemoMode ? "Allocation feed" : "Project-reported allocation feed",
    );
    if (isDemoMode && !document.querySelector("#rewards .simulation-disclosure")) {
      const tableMeta = document.querySelector("#rewards .table-meta");
      if (tableMeta) {
        const disclosure = document.createElement("div");
        disclosure.className = "simulation-disclosure";
        disclosure.textContent = "Sample data only · no real payouts";
        tableMeta.after(disclosure);
      }
    }

    renderRewardPool();
    startCountdown();

    const checkerLabel = document.querySelector(".checker-label");
    setText(checkerLabel, "Wallet address");
    const walletInput = document.querySelector("#wallet-address");
    if (walletInput) {
      walletInput.disabled = false;
      walletInput.placeholder = "Enter a Solana or EVM wallet address";
      walletInput.setAttribute("aria-describedby", "field-error");
    }
    const allocationButton = document.querySelector("#check-allocation");
    if (allocationButton && walletInput) {
      const validateButton = allocationButton.cloneNode(true);
      validateButton.disabled = false;
      validateButton.textContent = "Check allocation";
      allocationButton.replaceWith(validateButton);
      validateButton.addEventListener("click", () => void validateWalletAddress(walletInput));
      walletInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
      walletInput.addEventListener("input", () => {
        const error = document.querySelector("#field-error");
        if (error) {
          error.setAttribute("role", "alert");
          error.textContent = "";
          error.style.color = "";
        }
      });
    }
    const headerInput = document.querySelector("#header-wallet-address");
    const headerForm = document.querySelector("#header-wallet-form");
    if (headerInput && walletInput) {
      headerInput.disabled = false;
      headerInput.placeholder = "Check a wallet address...";
      headerInput.setAttribute("aria-describedby", "field-error");
      headerInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
    }
    if (headerForm && headerInput && walletInput) {
      const headerCheckButton = headerForm.querySelector('button[aria-label="Check allocation"]');
      if (headerCheckButton) {
        headerCheckButton.type = "button";
        headerCheckButton.addEventListener("click", () => {
          walletInput.value = headerInput.value;
          void validateWalletAddress(walletInput);
          document.querySelector(".checker")?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      }
      headerForm.addEventListener("submit", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
    }
    const securityLine = document.querySelector(".security-line");
    if (securityLine) setLastTextNode(securityLine, "Read-only check. No signature or transaction.");

    setText(
      document.querySelector("#how .section-desc"),
      "Your eligible holding activity is translated into an estimated token reward.",
    );
    const steps = document.querySelectorAll("#how .step-card");
    const stepContent = [
      ["1 — HOLD", "Hold", "Hold eligible tokens in your wallet."],
      ["2 — EARN", "Earn", "Your eligible holding activity is translated into an estimated token reward."],
      ["3 — CLAIM", "Claim", "Connect your wallet and claim your available rewards."],
    ];
    steps.forEach((step, index) => {
      if (!stepContent[index]) return;
      const [number, title, description] = stepContent[index];
      setText(step.querySelector(".step-no"), number);
      setText(step.querySelector("h3"), title);
      setText(step.querySelector("p"), description);
    });
    setText(document.querySelector("#security .section-label"), "Security and data");
    setText(document.querySelector("#security h2"), "Check first. Connect when ready.");
    const trustItems = document.querySelectorAll("#security .trust-item > span:last-child");
    [
      "The allocation check uses only a public wallet address.",
      "Connecting requests account access only—never a transaction.",
      "Token identity is loaded directly from Dexscreener market data.",
    ].forEach((message, index) => setText(trustItems[index], message));
  }

  function observeTokenName() {
    tokenNameElement = document.querySelector("#token-name");
    if (!tokenNameElement) return;
    const applyName = () => {
      if (settings.name) setText(tokenNameElement, settings.name);
      const name = settings.name || tokenNameElement.textContent.trim();
      if (name && name !== "Token Rewards") {
        document.title = `${name} — Hold & Earn`;
        const openGraphTitle = document.querySelector('meta[property="og:title"]');
        const openGraphUrl = document.querySelector('meta[property="og:url"]');
        const twitterTitle = document.querySelector('meta[name="twitter:title"]');
        if (openGraphTitle) openGraphTitle.content = document.title;
        if (openGraphUrl) openGraphUrl.content = location.href;
        if (twitterTitle) twitterTitle.content = document.title;
      }
    };
    new MutationObserver(applyName).observe(tokenNameElement, { childList: true, characterData: true, subtree: true });
    applyName();
  }

  async function loadProjectSettings() {
    if (!contract) return;
    const response = await fetch(`/.netlify/functions/tokens?contract=${encodeURIComponent(contract)}`, {
      cache: "no-store",
    });
    const data = response.status === 404 ? {} : await response.json();
    if (!response.ok && response.status !== 404) {
      throw new Error(data.error || "Unable to load project settings.");
    }
    const entry = response.status === 404 ? {} : data.token || data;
    const nextSettings = {
      name: typeof entry.name === "string" ? entry.name : "",
      rewardPool: typeof entry.rewardPool === "string" ? entry.rewardPool : "",
      rewardDistributed: typeof entry.rewardDistributed === "string" ? entry.rewardDistributed : "",
      rewardEndsAt: typeof entry.rewardEndsAt === "string" ? entry.rewardEndsAt : "",
      rewardActivity: Array.isArray(entry.rewardActivity) ? entry.rewardActivity : [],
    };
    const snapshot = JSON.stringify(nextSettings);
    if (snapshot === projectSettingsSnapshot) return;
    projectSettingsSnapshot = snapshot;
    Object.assign(settings, nextSettings);
    if (isDemoMode) {
      const configuredInitial = parseAmount(settings.rewardPool);
      const initial = configuredInitial ?? demoInitialPool;
      const distributed = parseAmount(settings.rewardDistributed)
        ?? (configuredInitial === null ? demoInitialDistributed : 0);
      demoPoolBase = {
        remainingCents: Math.round(Math.max(initial - distributed, 0) * 100),
        distributedCents: Math.round(distributed * 100),
      };
    }
    if (tokenNameElement && settings.name) setText(tokenNameElement, settings.name);
    applySafePresentation();
    renderRewardActivity();
  }

  async function refreshProjectSettings() {
    if (document.visibilityState !== "visible") return;
    try {
      await loadProjectSettings();
      refreshFailureReported = false;
    } catch (error) {
      console.error("Could not refresh project settings:", error);
      if (!refreshFailureReported) showMessage("Live reward activity could not be refreshed.");
      refreshFailureReported = true;
    }
  }

  async function connectReadOnly() {
    try {
      let address;
      const walletNetwork = selectedWalletNetwork
        || (solanaAddress ? "Solana" : evmAddress ? "EVM" : "");
      if (walletNetwork === "Solana" && window.solana?.connect) {
        const result = await window.solana.connect();
        address = result.publicKey?.toString();
      } else if (walletNetwork === "EVM" && window.ethereum?.request) {
        const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
        address = accounts[0];
      } else {
        showMessage("No compatible wallet extension was found.");
        return;
      }
      if (!address) {
        showMessage("The wallet did not return a public address.");
        return;
      }
      const shortAddress = compactAddress(address);
      document.querySelectorAll(".connectAndClaim").forEach((button) => {
        const label = button.querySelector("span");
        if (label) label.textContent = shortAddress;
        else button.textContent = shortAddress;
        button.title = address;
      });
      showMessage(`Connected ${shortAddress}. No signature or transaction was requested.`);
    } catch (error) {
      showMessage(error.message || "Wallet connection was cancelled or failed.");
    }
  }

  function initialize() {
    observeTokenName();
    applySafePresentation();
    if (isDemoMode) seedDemoActivity();
    renderRewardActivity();
    const chain = document.querySelector("#chain-pill");
    if (chain) new MutationObserver(renderRewardActivity).observe(chain, { childList: true, characterData: true, subtree: true });

    void refreshProjectSettings();
    window.setInterval(() => void refreshProjectSettings(), 10_000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void refreshProjectSettings();
    });
    if (isDemoMode) window.setInterval(addDemoActivity, 1_000);
    if (isDemoMode) window.setInterval(advanceDemoPool, 1000);
  }

  window.openModal = connectReadOnly;
  document.addEventListener("DOMContentLoaded", initialize, { once: true });
})();
