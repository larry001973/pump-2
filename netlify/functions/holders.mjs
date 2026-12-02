const contractPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=60, s-maxage=60",
};

function respond(statusCode, body) {
  return new Response(JSON.stringify(body), { status: statusCode, headers });
}

async function rpcCall(rpcUrl, method, params, id) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Solana RPC returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.error) throw new Error(result.error.message || "Solana RPC request failed.");
  return result.result;
}

export default async (request) => {
  if (request.method !== "GET") return respond(405, { error: "Method not allowed." });
  const contract = new URL(request.url).searchParams.get("contract")?.trim();
  if (!contractPattern.test(contract ?? "")) return respond(400, { error: "Provide a valid Solana mint address." });

  try {
    const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
    const [largest, supply] = await Promise.all([
      rpcCall(rpcUrl, "getTokenLargestAccounts", [contract], 1),
      rpcCall(rpcUrl, "getTokenSupply", [contract], 2),
    ]);
    const accounts = largest.value ?? [];
    if (!accounts.length) {
      return new Response(JSON.stringify({
        contract,
        supply: supply.value?.uiAmountString ?? null,
        decimals: supply.value?.decimals ?? null,
        holders: [],
        updatedAt: new Date().toISOString(),
      }), { status: 200, headers });
    }

    const details = await rpcCall(
      rpcUrl,
      "getMultipleAccounts",
      [accounts.map((account) => account.address), { encoding: "jsonParsed" }],
      3,
    );
    const holdersByOwner = new Map();
    for (let index = 0; index < accounts.length; index += 1) {
      const owner = details.value?.[index]?.data?.parsed?.info?.owner;
      if (!owner) continue;
      const amount = BigInt(accounts[index].amount);
      holdersByOwner.set(owner, (holdersByOwner.get(owner) ?? 0n) + amount);
    }

    const decimals = supply.value?.decimals ?? 0;
    const holders = [...holdersByOwner.entries()]
      .sort((left, right) => left[1] > right[1] ? -1 : left[1] < right[1] ? 1 : 0)
      .map(([address, rawAmount]) => ({
        address,
        amount: formatTokenAmount(rawAmount, decimals),
      }))
      .slice(0, 20);

    return new Response(JSON.stringify({
      contract,
      supply: supply.value?.uiAmountString ?? null,
      decimals,
      holders,
      updatedAt: new Date().toISOString(),
    }), { status: 200, headers });
  } catch (error) {
    return respond(502, { error: error.message || "Unable to load holder data from Solana RPC." });
  }
};

function formatTokenAmount(rawAmount, decimals) {
  const digits = rawAmount.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
