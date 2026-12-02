# Solana token page generator

This project adds a protected admin page and dynamically generated, shareable token pages to the existing static site. It accepts token addresses indexed by Dexscreener and uses Netlify Functions and Netlify Blobs for the admin API and saved settings.

## What it includes

- Admin page at `/admin.html` to import one or many token addresses copied from Dexscreener.
- The existing rewards-dashboard layout is used for the landing page and every generated token URL: `/?contract=...`.
- Netlify Edge Functions set per-token Open Graph and X card metadata on share-page requests. A PNG social card uses the matching token's Dexscreener logo and symbol in the branded Hold & Earn layout; its Geist font is bundled with the image function so text renders in Netlify. Configured reward-pool values are shown, and unconfigured pools use the labeled 1M/76.7% sample preview. Generated X posts include a unique `share` query value to avoid reusing stale X preview caches.
- After import, the admin page automatically generates a ready-to-copy rewards-and-allocation X post for every published token. Each post is randomized on every generation (intro, body, tags, emoji, and call-to-action), uses “pump fun” without the dot, and includes the current site origin and the token’s `/?contract=...` page URL. Click **Regenerate post** to get a new random variation.
- Import accepts a token address or a Dexscreener URL, one per line; posts use matching token metadata from Dexscreener when available (ticker/symbol) and fall back to the contract and page link if market data is unavailable. Posts are generated for manual review and copying; the app does not publish to X.
- Live market data from Dexscreener.
- Optional project-reported reward-pool total, amount distributed, program end date and time, and recent reward activity. The activity feed checks for admin updates every 10 seconds while the page is visible. These values are informational and are not verified on-chain; there is no reward eligibility calculation, claim, or payout.
- A simulated preview on every generated token URL by default. It starts with a 10,000,000-token pool, 3,710,132.27 distributed, and a five-day countdown when no pool settings are configured. It adds the same randomly selected 10.00–100.00 token increment to the remaining and distributed figures each second, keeps the initial pool fixed, and changes sample activity rows every second. Admin-configured pool, distributed amount, and end date override those defaults. Clicking **Check allocation** shows a verification animation followed by a sample allocation result in the checker panel; this is not a real eligibility calculation or payout. The green “Live updates” badge and “Allocation feed” caption describe the refreshing display; a nearby “Sample data only · no real payouts” note clarifies that these are not real wallets or payouts. Add `&demo=0` to any token URL to disable simulation.
- Optional read-only wallet connection. The page never asks a wallet to sign a message or transaction.

## Run locally

1. Install Node.js 20 or newer.
2. From the project directory, run `npm install`.
3. Start the local development server:

   ```sh
   npm run dev
   ```

4. Open `http://localhost:8888` for the landing page or `http://localhost:8888/admin.html` for the admin panel. To use the same admin key locally, create a root `.env.local` containing `PUMP_ADMIN_KEY=your-existing-key`, then restart the server. This server-only file is ignored by Git and blocked from static requests. If neither an environment variable nor `.env.local` sets `PUMP_ADMIN_KEY`, the server generates a temporary key and prints it in the terminal; paste that key into the admin form.

Local imports are saved in `.local-data/tokens.json`, which is ignored by Git. The local server runs the functions and serves the landing page without requiring Netlify CLI or a linked site.

For improved RPC limits, set `SOLANA_RPC_URL` to a trusted Solana mainnet RPC endpoint. The default public RPC may rate-limit requests.

## Deploy to Netlify

1. Push this project to a Git provider and import it into Netlify, or use the Netlify CLI to link and deploy it.
2. In **Site configuration → Environment variables**, add:
   - `PUMP_ADMIN_KEY`: a long, unique secret used to authorize admin API requests.
   - `SOLANA_RPC_URL` (optional): a trusted Solana mainnet JSON-RPC endpoint.
3. Trigger a deploy so the function environment receives the variables.
4. Open `/admin.html`, authenticate with `PUMP_ADMIN_KEY`, and import token addresses.

Netlify Blobs persist imported token settings across deploys. The admin list supports opening, copying, and removing published pages; to change a token address, remove the old record and import the new address. Do not commit the admin key or put it in client-side code.

## Import format

Put one token address or Dexscreener URL per line, or use `Display name,token address` to set a custom page name. EVM addresses are matched without regard to letter case; other address formats are matched as entered. If an address appears on more than one network, the page uses the matching market with the most liquidity. If no custom name is provided, the page uses the token name from Dexscreener.

After each import, the published token cards display randomized rewards-and-allocation X post text with a link to the current site’s token page. Review and copy the post from the admin page; X posting is not automated.

The admin form can optionally set an initial reward pool, the amount distributed so far, and a program end date and time. For generated pages, those values customize the simulated preview; if omitted, the page uses the preview defaults described above. Remaining pool is displayed as `max(initial pool - distributed, 0)`, and its countdown updates every second. Up to 20 reward activity rows can be entered, one per line in `wallet address,amount,time` format (for example, `7xK...abc,125.5,2 hours ago`). No reward activity is verified on-chain or paid out by this app.

## Data and security notes

- Market data is served by Dexscreener and can be unavailable for unindexed pairs.
- A connected wallet is used only to display its public address. No private keys are requested or stored, and no transaction or message-signing methods are called.
- Admin requests require the server-side `PUMP_ADMIN_KEY`. Public pages expose only the token's configured display details.
