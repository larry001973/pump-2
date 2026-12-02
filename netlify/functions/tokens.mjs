import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};
const contractPattern = /^[A-Za-z0-9._=-]{8,128}$/;
const localStorePath = path.resolve(".local-data/tokens.json");
let localWriteQueue = Promise.resolve();

function respond(statusCode, body) {
  return new Response(JSON.stringify(body), { status: statusCode, headers: jsonHeaders });
}

async function readLocalTokens() {
  try {
    return JSON.parse(await readFile(localStorePath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function createLocalStore() {
  return {
    async get(key) {
      const tokens = await readLocalTokens();
      return tokens[key] ?? null;
    },
    async list({ prefix }) {
      const tokens = await readLocalTokens();
      return { blobs: Object.keys(tokens).filter((key) => key.startsWith(prefix)).map((key) => ({ key })) };
    },
    async setJSON(key, value) {
      const update = localWriteQueue.then(async () => {
        const tokens = await readLocalTokens();
        tokens[key] = value;
        await mkdir(path.dirname(localStorePath), { recursive: true });
        const temporaryPath = `${localStorePath}.tmp`;
        await writeFile(temporaryPath, JSON.stringify(tokens, null, 2));
        await rename(temporaryPath, localStorePath);
      });
      localWriteQueue = update.catch(() => {});
      return update;
    },
    async delete(key) {
      const update = localWriteQueue.then(async () => {
        const tokens = await readLocalTokens();
        delete tokens[key];
        await mkdir(path.dirname(localStorePath), { recursive: true });
        const temporaryPath = `${localStorePath}.tmp`;
        await writeFile(temporaryPath, JSON.stringify(tokens, null, 2));
        await rename(temporaryPath, localStorePath);
      });
      localWriteQueue = update.catch(() => {});
      return update;
    },
  };
}

function tokenStore() {
  return process.env.PUMP_LOCAL_DEV === "1" ? createLocalStore() : getStore("pump-token-pages");
}

function isAuthorized(request) {
  const expected = process.env.PUMP_ADMIN_KEY;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !provided) return false;
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length
    && timingSafeEqual(expectedBuffer, providedBuffer);
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object" || typeof entry.contract !== "string") {
    throw new Error("Each entry must include a token address.");
  }
  const contract = entry.contract.trim();
  if (!contractPattern.test(contract)) throw new Error(`Invalid token address: ${contract}`);
  const normalizedContract = /^0x/i.test(contract) ? contract.toLowerCase() : contract;
  const name = typeof entry.name === "string" ? entry.name.trim().slice(0, 60) : "";
  const rewardPool = typeof entry.rewardPool === "string" ? entry.rewardPool.trim().slice(0, 40) : "";
  const rewardDistributed = typeof entry.rewardDistributed === "string" ? entry.rewardDistributed.trim().slice(0, 40) : "";
  const rewardEndsAt = typeof entry.rewardEndsAt === "string" ? entry.rewardEndsAt.trim() : "";
  if (rewardPool && !/^\d+(?:\.\d+)?$/.test(rewardPool.replaceAll(",", ""))) {
    throw new Error("Initial reward pool must be numeric.");
  }
  if (rewardDistributed && !/^\d+(?:\.\d+)?$/.test(rewardDistributed.replaceAll(",", ""))) {
    throw new Error("Distributed reward amount must be numeric.");
  }
  if (rewardEndsAt && !Number.isFinite(Date.parse(rewardEndsAt))) {
    throw new Error("Reward end date must be a valid date.");
  }
  if (entry.rewardActivity !== undefined && !Array.isArray(entry.rewardActivity)) {
    throw new Error("Reward activity must be an array.");
  }
  if ((entry.rewardActivity?.length ?? 0) > 20) {
    throw new Error("Provide no more than 20 reward activity entries.");
  }
  const rewardActivity = (entry.rewardActivity ?? []).map((event) => {
      if (!event || typeof event !== "object") throw new Error("Reward activity entries must be objects.");
      const wallet = typeof event.wallet === "string" ? event.wallet.trim().slice(0, 128) : "";
      const amount = typeof event.amount === "string" ? event.amount.trim().slice(0, 40) : "";
      const time = typeof event.time === "string" ? event.time.trim().slice(0, 40) : "";
      if (!wallet || !time || !/^\d+(?:\.\d+)?$/.test(amount.replaceAll(",", ""))) {
        throw new Error("Each reward activity entry needs a wallet, numeric amount, and time.");
      }
      return { wallet, amount: amount.replaceAll(",", ""), time };
    });
  return {
    contract: normalizedContract,
    name,
    rewardPool: rewardPool.replaceAll(",", ""),
    rewardDistributed: rewardDistributed.replaceAll(",", ""),
    rewardEndsAt,
    rewardActivity,
  };
}

export default async (request) => {
  const url = new URL(request.url);
  const contract = url.searchParams.get("contract")?.trim();

  if (request.method === "GET" && contract) {
    if (!contractPattern.test(contract)) return respond(400, { error: "Invalid token address." });
    const store = tokenStore();
    const token = await store.get(`token:${contract}`, { type: "json" });
    return token
      ? new Response(JSON.stringify(token), { status: 200, headers: jsonHeaders })
      : respond(404, { error: "No reward program settings are configured for this token." });
  }

  if (!["GET", "POST", "DELETE"].includes(request.method)) {
    return respond(405, { error: "Method not allowed." });
  }
  if (!process.env.PUMP_ADMIN_KEY) {
    return respond(503, { error: "Admin access is not configured. Set PUMP_ADMIN_KEY in Netlify." });
  }
  if (!isAuthorized(request)) return respond(401, { error: "Admin key is missing or incorrect." });

  if (request.method === "DELETE") {
    if (!contractPattern.test(contract ?? "")) return respond(400, { error: "Provide a valid token address." });
    const store = tokenStore();
    await store.delete(`token:${contract}`);
    return respond(200, { deleted: true });
  }

  if (request.method === "GET") {
    const store = tokenStore();
    const { blobs } = await store.list({ prefix: "token:" });
    const tokens = await Promise.all(blobs.map(({ key }) => store.get(key, { type: "json" })));
    return respond(200, { tokens: tokens.filter(Boolean) });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return respond(400, { error: "Request body must be valid JSON." });
  }
  if (!Array.isArray(payload?.tokens) || payload.tokens.length === 0 || payload.tokens.length > 50) {
    return respond(400, { error: "Provide between 1 and 50 token entries." });
  }

  let entries;
  try {
    entries = payload.tokens.map(normalizeEntry);
  } catch (error) {
    return respond(400, { error: error.message });
  }

  const uniqueEntries = [...new Map(entries.map((entry) => [entry.contract, entry])).values()];
  const store = tokenStore();
  const saved = await Promise.all(uniqueEntries.map(async (entry) => {
    const key = `token:${entry.contract}`;
    const previous = await store.get(key, { type: "json" });
    const token = {
      ...entry,
      createdAt: previous?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await store.setJSON(key, token);
    return {
      ...token,
      url: `${url.origin}/?contract=${encodeURIComponent(token.contract)}`,
    };
  }));
  return respond(200, { tokens: saved });
};
