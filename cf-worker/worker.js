/**
 * PornhubX Cloudflare Worker
 * - Public SPA + SEO
 * - D1: products, categories, users, wallets
 * - Auth: register / login / me / logout
 * - Creator registration auto-creates a wallet row (address only; no private keys in D1)
 */

const SITE_URL = "https://pornhubx.live";
const SITE_NAME = "PornhubX";
const HOME_TITLE = "PornhubX — Premium Creator Content";
const HOME_DESCRIPTION =
  "Discover creators, explore photos and videos, and access premium digital content on PornhubX.";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) =>
    ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[char]
  );
}

function jsonResponse(data, status = 200, method = "GET") {
  return new Response(method === "HEAD" ? null : JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "Content-Type, Authorization",
      "access-control-allow-methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
    },
  });
}

function corsPreflight() {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "Content-Type, Authorization",
      "access-control-allow-methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
      "access-control-max-age": "86400",
    },
  });
}

function id() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

// ─── Password hashing (PBKDF2 via Web Crypto) ────────────────────────────────

async function hashPassword(password, saltB64) {
  const enc = new TextEncoder();
  const salt = saltB64
    ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0))
    : crypto.getRandomValues(new Uint8Array(16));

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );

  const hash = btoa(String.fromCharCode(...new Uint8Array(bits)));
  const saltOut = btoa(String.fromCharCode(...salt));
  return `${saltOut}:${hash}`;
}

async function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [saltB64] = stored.split(":");
  const attempt = await hashPassword(password, saltB64);
  return attempt === stored;
}

// ─── Session tokens (HMAC-signed, no external deps) ──────────────────────────

async function getJwtSecret(env) {
  // Prefer env.JWT_SECRET (Wrangler secret). Fallback for early dev only.
  return env.JWT_SECRET || "pornhubx-dev-secret-change-me";
}

async function signToken(payload, env) {
  const secret = await getJwtSecret(env);
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = btoa(JSON.stringify(payload));
  const data = `${header}.${body}`;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(data)
  );
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  return `${data}.${sigB64}`;
}

async function verifyToken(token, env) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, sigB64] = parts;
    const data = `${header}.${body}`;

    const secret = await getJwtSecret(env);
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sig = Uint8Array.from(atob(sigB64), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sig,
      new TextEncoder().encode(data)
    );
    if (!ok) return null;

    const payload = JSON.parse(atob(body));
    if (payload.exp && Date.now() / 1000 > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function getBearer(request) {
  const h = request.headers.get("Authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

async function requireUser(request, env) {
  const token = getBearer(request);
  if (!token) return null;
  const payload = await verifyToken(token, env);
  if (!payload?.sub) return null;

  const user = await env.DB.prepare(
    `SELECT id, email, username, display_name, role, status, bio, avatar_url, cover_url,
            plus_verified, bro_verified, created_at
     FROM users WHERE id = ?`
  )
    .bind(payload.sub)
    .first();

  if (!user || user.status !== "active") return null;
  return user;
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
    status: row.status,
    bio: row.bio,
    avatar_url: row.avatar_url,
    cover_url: row.cover_url,
    plus_verified: !!row.plus_verified,
    bro_verified: !!row.bro_verified,
    created_at: row.created_at,
  };
}

// ─── Creator wallet (address only — NO private keys in D1) ───────────────────
// Production: replace with a real custody / KMS provider.
// Here we generate a deterministic-looking public address placeholder per user+chain.

function generateCreatorWalletAddress(userId, blockchain = "SOL") {
  // Not a real on-chain keypair. Placeholder address for dashboard display
  // until a secure wallet infrastructure is connected.
  const raw = `${userId}:${blockchain}:pornhubx-creator`;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  const hex = hash.toString(16).padStart(8, "0") + userId.replace(/-/g, "").slice(0, 24);

  if (blockchain === "SOL") {
    // Base58-ish placeholder (not a valid Solana key — replace with real generation)
    return `PX${hex.slice(0, 40)}`;
  }
  if (blockchain === "ETH") {
    return `0x${hex.slice(0, 40)}`;
  }
  return `${blockchain}_${hex.slice(0, 32)}`;
}


// ─── User wallets + internal USD balance (Phase 4 model) ─────────────────────
// Users deposit crypto to their deposit addresses → balance credited (monitor later).
// Purchases/memberships debit balance. Product spend: 80% seller, 20% platform.

const PLATFORM_USER_ID = "platform";
const MEMBERSHIP_PRICES = { plus: 15, pro: 25 }; // USD
const PLATFORM_FEE_RATE = 0.2;

const DEPOSIT_CHAINS = ["SOL", "ETH", "BTC", "USDC", "USDT"];

function generateDepositAddress(userId, blockchain) {
  const raw = `${userId}:${blockchain}:pornhubx-deposit-v1`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16).padStart(8, "0") + userId.replace(/-/g, "");
  if (blockchain === "ETH" || blockchain === "USDC" || blockchain === "USDT") {
    return `0x${hex.slice(0, 40)}`;
  }
  if (blockchain === "BTC") {
    return `bc1q${hex.slice(0, 38)}`;
  }
  // SOL-style placeholder
  return `PX${hex.slice(0, 42)}`;
}

async function ensureUserWallet(env, userId) {
  const addresses = {};
  for (const chain of DEPOSIT_CHAINS) {
    let row = await env.DB.prepare(
      `SELECT id, user_id, blockchain, wallet_address, status FROM wallets
       WHERE user_id = ? AND blockchain = ? LIMIT 1`
    )
      .bind(userId, chain)
      .first();
    if (!row) {
      const wid = id();
      const addr = generateDepositAddress(userId, chain);
      const created = nowIso();
      try {
        await env.DB.prepare(
          `INSERT INTO wallets (id, user_id, wallet_type, blockchain, wallet_address, status, created_at)
           VALUES (?, ?, 'user', ?, ?, 'active', ?)`
        )
          .bind(wid, userId, chain, addr, created)
          .run();
      } catch (_) {
        try {
          await env.DB.prepare(
            `INSERT INTO wallets (id, user_id, wallet_type, blockchain, wallet_address, status, created_at)
             VALUES (?, ?, 'deposit', ?, ?, 'active', ?)`
          )
            .bind(wid, userId, chain, addr, created)
            .run();
        } catch (e2) {
          // table may use different columns — skip chain
          continue;
        }
      }
      row = { id: wid, user_id: userId, blockchain: chain, wallet_address: addr, status: "active" };
    }
    addresses[chain] = row.wallet_address;
  }

  // Ensure USD balance row
  try {
    const bal = await env.DB.prepare(
      `SELECT user_id, balance_usd FROM wallet_balances WHERE user_id = ?`
    )
      .bind(userId)
      .first();
    if (!bal) {
      await env.DB.prepare(
        `INSERT INTO wallet_balances (user_id, balance_usd, updated_at) VALUES (?, 0, ?)`
      )
        .bind(userId, nowIso())
        .run();
    }
  } catch (_) {
    // wallet_balances table may not exist yet
  }

  return addresses;
}

async function getBalanceUsd(env, userId) {
  try {
    const row = await env.DB.prepare(
      `SELECT balance_usd FROM wallet_balances WHERE user_id = ?`
    )
      .bind(userId)
      .first();
    return Number(row?.balance_usd || 0);
  } catch (_) {
    return 0;
  }
}

async function setBalanceUsd(env, userId, next) {
  const v = Math.max(0, Math.round(Number(next) * 1e6) / 1e6);
  const ts = nowIso();
  const existing = await env.DB.prepare(
    `SELECT user_id FROM wallet_balances WHERE user_id = ?`
  )
    .bind(userId)
    .first();
  if (existing) {
    await env.DB.prepare(
      `UPDATE wallet_balances SET balance_usd = ?, updated_at = ? WHERE user_id = ?`
    )
      .bind(v, ts, userId)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO wallet_balances (user_id, balance_usd, updated_at) VALUES (?, ?, ?)`
    )
      .bind(userId, v, ts)
      .run();
  }
  return v;
}

async function adjustBalance(env, userId, delta, meta = {}) {
  const cur = await getBalanceUsd(env, userId);
  const next = cur + Number(delta);
  if (next < -1e-9) {
    const err = new Error("Insufficient wallet balance");
    err.code = "INSUFFICIENT";
    err.balance = cur;
    throw err;
  }
  const saved = await setBalanceUsd(env, userId, next);
  try {
    await env.DB.prepare(
      `INSERT INTO ledger (id, user_id, type, amount, currency, ref_type, ref_id, note, created_at)
       VALUES (?, ?, ?, ?, 'USD', ?, ?, ?, ?)`
    )
      .bind(
        id(),
        userId,
        meta.type || "adjust",
        Number(delta),
        meta.ref_type || null,
        meta.ref_id || null,
        meta.note || null,
        nowIso()
      )
      .run();
  } catch (_) {}
  return saved;
}

async function ensurePlatformBalance(env) {
  try {
    const row = await env.DB.prepare(
      `SELECT user_id FROM wallet_balances WHERE user_id = ?`
    )
      .bind(PLATFORM_USER_ID)
      .first();
    if (!row) {
      await env.DB.prepare(
        `INSERT INTO wallet_balances (user_id, balance_usd, updated_at) VALUES (?, 0, ?)`
      )
        .bind(PLATFORM_USER_ID, nowIso())
        .run();
    }
  } catch (_) {}
}


async function ensureCreatorWallet(env, userId) {
  const existing = await env.DB.prepare(
    `SELECT id, user_id, wallet_type, blockchain, wallet_address, status, created_at
     FROM wallets WHERE user_id = ? AND wallet_type = 'creator' AND blockchain = 'SOL' LIMIT 1`
  )
    .bind(userId)
    .first();

  if (existing) return existing;

  const walletId = id();
  const address = generateCreatorWalletAddress(userId, "SOL");
  const created = nowIso();

  await env.DB.prepare(
    `INSERT INTO wallets (id, user_id, wallet_type, blockchain, wallet_address, status, created_at)
     VALUES (?, ?, 'creator', 'SOL', ?, 'active', ?)`
  )
    .bind(walletId, userId, address, created)
    .run();

  return {
    id: walletId,
    user_id: userId,
    wallet_type: "creator",
    blockchain: "SOL",
    wallet_address: address,
    status: "active",
    created_at: created,
  };
}

// ─── HTML pages (SEO / privacy / offline) ────────────────────────────────────

function isSocialBot(request) {
  const ua = request.headers.get("user-agent") || "";
  return /facebookexternalhit|Facebot|Twitterbot|WhatsApp|LinkedInBot|Slackbot|TelegramBot|Discordbot|Pinterest|SkypeUriPreview/i.test(
    ua
  );
}

function isSearchBot(request) {
  const ua = request.headers.get("user-agent") || "";
  return /Googlebot|Google-InspectionTool|GoogleOther|Bingbot|BingPreview|DuckDuckBot|YandexBot|Baiduspider|Applebot|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|PerplexityBot|Bytespider|Meta-ExternalAgent|Meta-ExternalFetcher|Amazonbot|cohere-ai/i.test(
    ua
  );
}

function createHomePreview() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(HOME_TITLE)}</title>
<meta name="description" content="${escapeHtml(HOME_DESCRIPTION)}">
<link rel="canonical" href="${SITE_URL}/">
<meta name="robots" content="index,follow">
<meta name="theme-color" content="#000000">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${escapeHtml(HOME_TITLE)}">
<meta property="og:description" content="${escapeHtml(HOME_DESCRIPTION)}">
<meta property="og:url" content="${SITE_URL}/">
<meta property="og:image" content="${SITE_URL}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(HOME_TITLE)}">
<meta name="twitter:description" content="${escapeHtml(HOME_DESCRIPTION)}">
<meta name="twitter:image" content="${SITE_URL}/og-image.png">
</head>
<body>
<h1>${SITE_NAME}</h1>
<p>${escapeHtml(HOME_DESCRIPTION)}</p>
<p>This platform is intended for adults aged 18 and over.</p>
<a href="${SITE_URL}/">Visit PornhubX</a>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}

function createPrivacyPolicyPage() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#000000">
<meta name="robots" content="index,follow">
<title>Privacy Policy — PornhubX</title>
<meta name="description" content="Learn how PornhubX processes and protects personal information.">
<link rel="canonical" href="${SITE_URL}/privacy-policy">
<style>
* { box-sizing: border-box; }
body { margin: 0; background: #000; color: #eee; font-family: Arial, Helvetica, sans-serif; line-height: 1.7; }
header { background: #090909; border-bottom: 1px solid #292929; padding: 18px 22px; }
.brand { max-width: 760px; margin: auto; color: #fff; font-size: 23px; font-weight: 800; }
main { max-width: 760px; margin: auto; padding: 38px 22px 70px; }
h1, h2 { color: #fff; }
h1 { font-size: 32px; }
h2 { font-size: 20px; margin-top: 32px; }
p, li { color: #c4c4c4; font-size: 15px; }
a { color: #ff8a32; }
footer { border-top: 1px solid #292929; padding: 24px; text-align: center; color: #888; font-size: 13px; }
</style>
</head>
<body>
<header><div class="brand">PornhubX</div></header>
<main>
<h1>Privacy Policy</h1>
<p>Last updated: December 31, 2026</p>
<p>This Privacy Policy explains how PornhubX processes information when people visit or use the PornhubX website and services.</p>
<h2>1. Age restriction</h2>
<p>PornhubX is intended only for adults aged 18 or older, or the higher minimum age required by applicable law.</p>
<h2>2. Information we process</h2>
<ul>
<li>Account information such as email, username and profile details.</li>
<li>Content uploaded by creators.</li>
<li>Purchases, subscriptions and transaction references.</li>
<li>Creator earnings and payout records.</li>
<li>Technical and security logs.</li>
</ul>
<h2>3. Contact</h2>
<p>Use the support channel on the PornhubX website for privacy requests.</p>
</main>
<footer>© PornhubX. All rights reserved.</footer>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}

function createOfflinePage() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PornhubX — Offline</title>
<style>
body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; background:#000; color:#fff; font-family:Arial,sans-serif; text-align:center; }
button { border:0; border-radius:24px; padding:14px 28px; background:#f97316; color:#fff; font-size:16px; font-weight:bold; }
</style>
</head>
<body>
<main>
<h1>PornhubX</h1>
<h2>You're offline</h2>
<p>Reconnect and try again.</p>
<button onclick="window.location.reload()">Try again</button>
</main>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
    },
  });
}

// ─── D1 queries ──────────────────────────────────────────────────────────────

async function getDatabaseHealth(env) {
  if (!env.DB) throw new Error("D1 binding DB is missing");
  const result = await env.DB.prepare("SELECT 1 AS connected").first();
  return result?.connected === 1;
}

async function getPublicProducts(env, url) {
  const requestedLimit = Number(url.searchParams.get("limit") || 20);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(Math.floor(requestedLimit), 1), 50)
    : 20;

  const result = await env.DB.prepare(
    `
    SELECT
      p.id, p.creator_id, p.title, p.description, p.product_type,
      p.price, p.currency, p.thumbnail_key, p.preview_key, p.visibility,
      p.status, p.created_at,
      u.username AS creator_username,
      u.display_name AS creator_name,
      u.plus_verified AS creator_plus_verified,
      u.bro_verified AS creator_bro_verified
    FROM products p
    LEFT JOIN users u ON u.id = p.creator_id
    WHERE p.status = 'active' AND p.visibility = 'public'
    ORDER BY p.created_at DESC
    LIMIT ?
  `
  )
    .bind(limit)
    .all();

  return result.results || [];
}

async function getPublicProductById(env, productId) {
  return env.DB.prepare(
    `
    SELECT
      p.id, p.creator_id, p.title, p.description, p.product_type,
      p.price, p.currency, p.thumbnail_key, p.preview_key, p.visibility,
      p.status, p.created_at,
      u.username AS creator_username,
      u.display_name AS creator_name,
      u.plus_verified AS creator_plus_verified,
      u.bro_verified AS creator_bro_verified
    FROM products p
    LEFT JOIN users u ON u.id = p.creator_id
    WHERE p.id = ? AND p.status = 'active'
  `
  )
    .bind(productId)
    .first();
}

async function getPublicCategories(env) {
  const result = await env.DB.prepare(
    `
    SELECT id, name, slug, description, image_key
    FROM categories
    WHERE status = 'active'
    ORDER BY sort_order ASC, name ASC
  `
  ).all();
  return result.results || [];
}

async function getPublicCreators(env, limit = 20) {
  const result = await env.DB.prepare(
    `
    SELECT id, username, display_name, bio, avatar_url, cover_url,
           plus_verified, bro_verified, created_at
    FROM users
    WHERE role = 'creator' AND status = 'active'
    ORDER BY created_at DESC
    LIMIT ?
  `
  )
    .bind(limit)
    .all();
  return result.results || [];
}

async function getCreatorByUsername(env, username) {
  return env.DB.prepare(
    `
    SELECT id, username, display_name, bio, avatar_url, cover_url,
           plus_verified, bro_verified, created_at, role, status
    FROM users
    WHERE username = ? AND role IN ('creator', 'admin') AND status = 'active'
  `
  )
    .bind(username.toLowerCase())
    .first();
}

// ─── Auth handlers ───────────────────────────────────────────────────────────

async function handleRegister(request, env) {
  if (!env.DB) return jsonResponse({ error: "Database unavailable" }, 500);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const username = String(body.username || "")
    .trim()
    .toLowerCase();
  const displayName = String(body.display_name || username).trim().slice(0, 40);
  const password = String(body.password || "");
  let role = String(body.role || "customer").toLowerCase();

  if (!["customer", "creator"].includes(role)) role = "customer";

  if (!email || !email.includes("@")) {
    return jsonResponse({ error: "Valid email is required" }, 400);
  }
  if (!username || username.length < 3 || username.length > 20) {
    return jsonResponse({ error: "Username must be 3–20 characters" }, 400);
  }
  if (!/^[a-z0-9_]+$/.test(username)) {
    return jsonResponse(
      { error: "Username may only contain a-z, 0-9, underscore" },
      400
    );
  }
  if (password.length < 8) {
    return jsonResponse({ error: "Password must be at least 8 characters" }, 400);
  }

  const existing = await env.DB.prepare(
    `SELECT id FROM users WHERE email = ? OR username = ? LIMIT 1`
  )
    .bind(email, username)
    .first();

  if (existing) {
    return jsonResponse({ error: "Email or username already registered" }, 409);
  }

  const userId = id();
  const passwordHash = await hashPassword(password);
  const created = nowIso();

  await env.DB.prepare(
    `
    INSERT INTO users (
      id, email, username, display_name, password_hash, role, status,
      plus_verified, bro_verified, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'active', 0, 0, ?, ?)
  `
  )
    .bind(userId, email, username, displayName, passwordHash, role, created, created)
    .run();

  let wallet = null;
  let deposit_addresses = {};
  try {
    deposit_addresses = await ensureUserWallet(env, userId);
  } catch (_) {}
  if (role === "creator") {
    wallet = await ensureCreatorWallet(env, userId);
  }

  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30; // 30 days
  const token = await signToken({ sub: userId, role, exp }, env);

  const user = publicUser({
    id: userId,
    email,
    username,
    display_name: displayName,
    role,
    status: "active",
    bio: null,
    avatar_url: null,
    cover_url: null,
    plus_verified: 0,
    bro_verified: 0,
    created_at: created,
  });

  return jsonResponse({
    token,
    session: { token, user_id: userId },
    user,
    wallet: wallet
      ? {
          blockchain: wallet.blockchain,
          wallet_address: wallet.wallet_address,
          status: wallet.status,
        }
      : null,
    deposit_addresses,
    balance_usd: 0,
  });
}

async function handleLogin(request, env) {
  if (!env.DB) return jsonResponse({ error: "Database unavailable" }, 500);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const password = String(body.password || "");

  if (!email || !password) {
    return jsonResponse({ error: "Email and password are required" }, 400);
  }

  const row = await env.DB.prepare(
    `SELECT * FROM users WHERE email = ? LIMIT 1`
  )
    .bind(email)
    .first();

  if (!row) {
    return jsonResponse({ error: "Invalid email or password" }, 401);
  }

  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) {
    return jsonResponse({ error: "Invalid email or password" }, 401);
  }

  if (row.status !== "active") {
    return jsonResponse({ error: "Account is not active" }, 403);
  }

  // Ensure creator wallet exists (for older accounts)
  let wallet = null;
  // Ensure deposit wallet exists for any user
  try { await ensureUserWallet(env, row.id); } catch (_) {}

  if (row.role === "creator" || row.role === "admin") {
    wallet = await ensureCreatorWallet(env, row.id);
  }

  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  const token = await signToken({ sub: row.id, role: row.role, exp }, env);

  return jsonResponse({
    token,
    session: { token, user_id: row.id },
    user: publicUser(row),
    wallet: wallet
      ? {
          blockchain: wallet.blockchain,
          wallet_address: wallet.wallet_address,
          status: wallet.status,
        }
      : null,
  });
}

async function handleMe(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
  return jsonResponse({ user: publicUser(user) });
}

async function handleLogout() {
  // Stateless JWT — client discards token. Endpoint kept for API symmetry.
  return jsonResponse({ ok: true });
}

async function handleMyWallet(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const deposit_addresses = await ensureUserWallet(env, user.id);
  const balance_usd = await getBalanceUsd(env, user.id);

  let creator_wallet = null;
  if (user.role === "creator" || user.role === "admin") {
    try {
      const wrow = await ensureCreatorWallet(env, user.id);
      creator_wallet = {
        blockchain: wrow.blockchain,
        wallet_address: wrow.wallet_address,
        status: wrow.status,
      };
    } catch (_) {}
  }

  return jsonResponse({
    balance_usd,
    deposit_addresses,
    wallet: {
      balance_usd,
      deposit_addresses,
      address: deposit_addresses.SOL || Object.values(deposit_addresses)[0] || null,
      sol_address: deposit_addresses.SOL || null,
      ...deposit_addresses,
    },
    creator_wallet,
  });
}

async function handleUpdateMe(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const displayName =
    body.display_name !== undefined
      ? String(body.display_name).trim().slice(0, 40)
      : user.display_name;
  const bio =
    body.bio !== undefined ? String(body.bio).trim().slice(0, 500) : user.bio;
  const avatarUrl =
    body.avatar_url !== undefined ? String(body.avatar_url).trim() : user.avatar_url;
  const coverUrl =
    body.cover_url !== undefined ? String(body.cover_url).trim() : user.cover_url;

  await env.DB.prepare(
    `
    UPDATE users
    SET display_name = ?, bio = ?, avatar_url = ?, cover_url = ?, updated_at = ?
    WHERE id = ?
  `
  )
    .bind(displayName, bio, avatarUrl, coverUrl, nowIso(), user.id)
    .run();

  const updated = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(user.id)
    .first();

  return jsonResponse({ user: publicUser(updated) });
}

// ─── Main fetch ──────────────────────────────────────────────────────────────


async function handleCreateProduct(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
  if (user.role !== "creator" && user.role !== "admin") {
    return jsonResponse({ error: "Creator account required" }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const title = String(body.title || "").trim().slice(0, 200);
  const productType = String(body.product_type || "photo").toLowerCase();
  const price = Number(body.price);
  const currency = String(body.currency || "USD").slice(0, 10);
  const visibility = String(body.visibility || "public").toLowerCase();
  const status = String(body.status || "active").toLowerCase();

  const allowedTypes = ["photo", "video", "collection", "bundle", "custom"];
  if (!title) return jsonResponse({ error: "Title is required" }, 400);
  if (!allowedTypes.includes(productType)) {
    return jsonResponse({ error: "Invalid product_type" }, 400);
  }
  if (!Number.isFinite(price) || price < 0) {
    return jsonResponse({ error: "Valid price is required" }, 400);
  }
  // Videos may be free (0); collections/bundles use paid price


  const productId = id();
  const created = nowIso();
  const thumbnailKey = body.thumbnail_key ? String(body.thumbnail_key).slice(0, 500) : null;
  const previewKey = body.preview_key ? String(body.preview_key).slice(0, 500) : null;
  const sizesJson = body.sizes ? JSON.stringify(body.sizes) : null;
  let description = String(body.description || "").trim().slice(0, 4800);
  if (sizesJson) {
    description = `${description}\n\n__SIZES__:${sizesJson}`.slice(0, 5000);
  }

  // Prefer columns that exist; ignore unknown column errors for sizes
  try {
    await env.DB.prepare(
      `
      INSERT INTO products (
        id, creator_id, title, description, product_type,
        price, currency, visibility, status,
        thumbnail_key, preview_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    )
      .bind(
        productId,
        user.id,
        title,
        description,
        productType,
        price,
        currency,
        visibility === "premium" ? "premium" : "public",
        status === "draft" ? "draft" : "active",
        thumbnailKey,
        previewKey,
        created,
        created
      )
      .run();
  } catch (e) {
    await env.DB.prepare(
      `
      INSERT INTO products (
        id, creator_id, title, description, product_type,
        price, currency, visibility, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    )
      .bind(
        productId,
        user.id,
        title,
        description,
        productType,
        price,
        currency,
        visibility === "premium" ? "premium" : "public",
        status === "draft" ? "draft" : "active",
        created,
        created
      )
      .run();
  }

  const product = await env.DB.prepare(
    `
    SELECT id, creator_id, title, description, product_type, price, currency,
           thumbnail_key, preview_key, visibility, status, created_at
    FROM products WHERE id = ?
  `
  )
    .bind(productId)
    .first();

  return jsonResponse({ product });
}


async function handleDeleteProduct(request, env, productId) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const row = await env.DB.prepare(
    `SELECT id, creator_id, thumbnail_key, preview_key FROM products WHERE id = ?`
  )
    .bind(productId)
    .first();

  if (!row) return jsonResponse({ error: "Not found" }, 404);
  if (row.creator_id !== user.id && user.role !== "admin") {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  // Best-effort remove R2 objects
  try {
    const bucket = env.MEDIA || env.R2 || env.BUCKET;
    if (bucket) {
      for (const k of [row.thumbnail_key, row.preview_key]) {
        if (k && typeof k === "string" && !k.startsWith("http")) {
          try {
            await bucket.delete(k);
          } catch (_) {}
        }
      }
    }
  } catch (_) {}

  await env.DB.prepare(`DELETE FROM products WHERE id = ?`).bind(productId).run();
  return jsonResponse({ ok: true, id: productId });
}

async function handleMyProducts(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const result = await env.DB.prepare(
    `
    SELECT id, creator_id, title, description, product_type, price, currency,
           thumbnail_key, preview_key, visibility, status, created_at
    FROM products
    WHERE creator_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `
  )
    .bind(user.id)
    .all();

  return jsonResponse({ products: result.results || [], count: (result.results || []).length });
}



async function handleSubscribe(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }
  const creatorId = String(body.creator_id || "").trim();
  if (!creatorId) return jsonResponse({ error: "creator_id required" }, 400);
  if (creatorId === user.id) return jsonResponse({ error: "Cannot subscribe to yourself" }, 400);

  // Optional follows table — ignore if missing
  try {
    const existing = await env.DB.prepare(
      `SELECT id FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1`
    ).bind(user.id, creatorId).first();
    if (existing) {
      await env.DB.prepare(`DELETE FROM follows WHERE follower_id = ? AND following_id = ?`)
        .bind(user.id, creatorId).run();
      return jsonResponse({ subscribed: false });
    }
    await env.DB.prepare(
      `INSERT INTO follows (id, follower_id, following_id, created_at) VALUES (?, ?, ?, ?)`
    ).bind(id(), user.id, creatorId, nowIso()).run();
    return jsonResponse({ subscribed: true });
  } catch (e) {
    // Table may not exist yet — still return ok for UI
    return jsonResponse({ subscribed: true, note: "follows table optional" });
  }
}


function getMediaBucket(env) {
  return env.MEDIA || env.R2 || env.BUCKET || null;
}

async function requireCreator(request, env) {
  const user = await requireUser(request, env);
  if (!user) return { error: jsonResponse({ error: "Unauthorized" }, 401) };
  if (user.role !== "creator" && user.role !== "admin") {
    return { error: jsonResponse({ error: "Creator account required" }, 403) };
  }
  return { user };
}

/** Small single-shot upload (kept for tiny files) */
async function handleMediaUpload(request, env) {
  const auth = await requireCreator(request, env);
  if (auth.error) return auth.error;
  const user = auth.user;

  const bucket = getMediaBucket(env);
  if (!bucket) {
    return jsonResponse({
      error: "R2 not configured. Add MEDIA bucket binding in wrangler, then redeploy.",
    }, 503);
  }

  let form;
  try {
    form = await request.formData();
  } catch (_) {
    return jsonResponse({ error: "Expected multipart form data" }, 400);
  }
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function") {
    return jsonResponse({ error: "file field required" }, 400);
  }

  let contentType = (file.type || "application/octet-stream").toLowerCase();
  let name = file.name || "upload.bin";
  if (contentType.includes("quicktime")) {
    contentType = "video/quicktime";
    if (!name.toLowerCase().endsWith(".mov")) name = name.replace(/\.[^.]+$/, "") + ".mov";
  }
  const extGuess = (name.split(".").pop() || "bin").toLowerCase();
  const key = `uploads/${user.id}/${Date.now()}-${id().slice(0, 8)}.${extGuess}`;
  const buf = await file.arrayBuffer();
  if (buf.byteLength > 95 * 1024 * 1024) {
    return jsonResponse({
      error: "File too large for single upload (413). Use chunked upload.",
      code: "USE_CHUNKED",
    }, 413);
  }
  await bucket.put(key, buf, {
    httpMetadata: { contentType },
  });

  return jsonResponse({
    key,
    url: `/media/${key}`,
    content_type: contentType,
  });
}

/** Start R2 multipart upload — avoids 413 on large videos */
async function handleUploadInit(request, env) {
  const auth = await requireCreator(request, env);
  if (auth.error) return auth.error;
  const user = auth.user;
  const bucket = getMediaBucket(env);
  if (!bucket) {
    return jsonResponse({ error: "R2 not configured (MEDIA binding)." }, 503);
  }

  let body = {};
  try {
    body = await request.json();
  } catch (_) {}
  let fileName = String(body.fileName || body.filename || "video.mp4");
  let contentType = String(body.contentType || body.mimeType || "video/mp4").toLowerCase();
  // iPhone often reports video/quicktime for camera roll clips
  if (contentType.includes("quicktime") || contentType.includes("mov")) {
    contentType = "video/quicktime";
    if (!fileName.toLowerCase().endsWith(".mov")) {
      fileName = fileName.replace(/\.[^.]+$/, "") + ".mov";
    }
  } else if (contentType.includes("webm")) {
    contentType = "video/webm";
  } else if (contentType.includes("video")) {
    contentType = contentType.includes("mp4") ? "video/mp4" : contentType;
    if (!/\.(mp4|m4v|webm|mov)$/i.test(fileName)) {
      fileName = fileName.replace(/\.[^.]+$/, "") + ".mp4";
    }
  }
  const extGuess = (fileName.split(".").pop() || "mp4").toLowerCase();
  const key = `uploads/${user.id}/${Date.now()}-${id().slice(0, 8)}.${extGuess}`;

  const multipart = await bucket.createMultipartUpload(key, {
    httpMetadata: { contentType },
  });

  return jsonResponse({
    key,
    uploadId: multipart.uploadId,
    content_type: contentType,
  });
}

/** Upload one part (keep each part under ~8MB to stay under edge limits) */
async function handleUploadPart(request, env) {
  const auth = await requireCreator(request, env);
  if (auth.error) return auth.error;
  const bucket = getMediaBucket(env);
  if (!bucket) return jsonResponse({ error: "R2 not configured" }, 503);

  const url = new URL(request.url);
  const key = url.searchParams.get("key");
  const uploadId = url.searchParams.get("uploadId");
  const partNumber = Number(url.searchParams.get("partNumber") || "0");
  if (!key || !uploadId || !Number.isFinite(partNumber) || partNumber < 1) {
    return jsonResponse({ error: "key, uploadId, partNumber required" }, 400);
  }

  const buf = await request.arrayBuffer();
  if (!buf || buf.byteLength === 0) {
    return jsonResponse({ error: "Empty part body" }, 400);
  }

  const multipart = bucket.resumeMultipartUpload(key, uploadId);
  const part = await multipart.uploadPart(partNumber, buf);
  return jsonResponse({
    etag: part.etag,
    partNumber,
  });
}

/** Complete multipart upload */
async function handleUploadComplete(request, env) {
  const auth = await requireCreator(request, env);
  if (auth.error) return auth.error;
  const bucket = getMediaBucket(env);
  if (!bucket) return jsonResponse({ error: "R2 not configured" }, 503);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const key = String(body.key || "");
  const uploadId = String(body.uploadId || "");
  const parts = Array.isArray(body.parts) ? body.parts : [];
  if (!key || !uploadId || !parts.length) {
    return jsonResponse({ error: "key, uploadId, parts required" }, 400);
  }

  const multipart = bucket.resumeMultipartUpload(key, uploadId);
  const normalized = parts
    .map((p) => ({
      partNumber: Number(p.partNumber),
      etag: String(p.etag),
    }))
    .sort((a, b) => a.partNumber - b.partNumber);

  await multipart.complete(normalized);
  return jsonResponse({
    key,
    url: `/media/${key}`,
    content_type: body.contentType || null,
  });
}

function guessMediaContentType(key, storedType) {
  const t = (storedType || "").toLowerCase();
  if (t && t !== "application/octet-stream") return storedType;
  const lower = (key || "").toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov") || lower.endsWith(".qt")) return "video/quicktime";
  if (lower.endsWith(".m4v")) return "video/mp4";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return storedType || "application/octet-stream";
}

function parseBytesRange(rangeHeader, size) {
  // bytes=start-end | bytes=start- | bytes=-suffix
  if (!rangeHeader || !rangeHeader.startsWith("bytes=") || !size) return null;
  const spec = rangeHeader.slice(6).split(",")[0].trim();
  const m = /^(\d*)-(\d*)$/.exec(spec);
  if (!m) return null;
  let start;
  let end;
  if (m[1] === "" && m[2] === "") return null;
  if (m[1] === "") {
    // suffix: last N bytes
    const suffix = Number(m[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Number(m[2]);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
    return null;
  }
  end = Math.min(end, size - 1);
  if (start >= size) return null;
  return { offset: start, length: end - start + 1, start, end };
}

/** Stream media from R2 with Range support (required for mobile video) */
async function handleMediaGet(request, env, key) {
  const bucket = env.MEDIA || env.R2 || env.BUCKET;
  if (!bucket) return jsonResponse({ error: "R2 not configured" }, 503);

  // HEAD or GET with optional Range
  const head = await bucket.head(key);
  if (!head) return jsonResponse({ error: "Not found" }, 404);

  const size = head.size || 0;
  const contentType = guessMediaContentType(key, head.httpMetadata?.contentType);
  const rangeHeader = request.headers.get("range") || request.headers.get("Range");
  const method = request.method.toUpperCase();

  const baseHeaders = new Headers();
  baseHeaders.set("access-control-allow-origin", "*");
  baseHeaders.set("access-control-expose-headers", "Content-Length, Content-Range, Accept-Ranges, Content-Type");
  baseHeaders.set("accept-ranges", "bytes");
  baseHeaders.set("cache-control", "public, max-age=86400, immutable");
  baseHeaders.set("content-type", contentType);
  if (size) baseHeaders.set("content-length", String(size));

  if (method === "HEAD") {
    return new Response(null, { status: 200, headers: baseHeaders });
  }

  const parsed = rangeHeader ? parseBytesRange(rangeHeader, size) : null;

  if (parsed) {
    const obj = await bucket.get(key, {
      range: { offset: parsed.offset, length: parsed.length },
    });
    if (!obj) return jsonResponse({ error: "Not found" }, 404);
    const headers = new Headers(baseHeaders);
    headers.set("content-length", String(parsed.length));
    headers.set(
      "content-range",
      `bytes ${parsed.start}-${parsed.end}/${size}`
    );
    return new Response(obj.body, { status: 206, headers });
  }

  const obj = await bucket.get(key);
  if (!obj) return jsonResponse({ error: "Not found" }, 404);
  const headers = new Headers(baseHeaders);
  if (size) headers.set("content-length", String(size));
  return new Response(obj.body, { status: 200, headers });
}


// ─── Phase 4: Purchases (crypto checkout, 80/20) ─────────────────────────────
async function handleCreatePurchase(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const productId = String(body.product_id || "").trim();
  const size = body.size ? String(body.size).slice(0, 20) : null;
  if (!productId) return jsonResponse({ error: "product_id required" }, 400);

  await ensureUserWallet(env, user.id);
  await ensurePlatformBalance(env);

  const product = await env.DB.prepare(
    `SELECT id, creator_id, title, price, currency, product_type, status
     FROM products WHERE id = ?`
  )
    .bind(productId)
    .first();

  if (!product || product.status !== "active") {
    return jsonResponse({ error: "Product not found" }, 404);
  }

  const amount = Number(product.price) || 0;
  if (amount <= 0) {
    return jsonResponse({ error: "This item is free — no purchase needed" }, 400);
  }

  const balance = await getBalanceUsd(env, user.id);
  if (balance < amount) {
    return jsonResponse({
      error: "Insufficient wallet balance. Deposit crypto to your PornhubX addresses first.",
      balance_usd: balance,
      required: amount,
    }, 402);
  }

  const platformFee = Math.round(amount * PLATFORM_FEE_RATE * 1e6) / 1e6;
  const creatorAmount = Math.round((amount - platformFee) * 1e6) / 1e6;
  const purchaseId = id();
  const created = nowIso();

  // Debit buyer
  try {
    await adjustBalance(env, user.id, -amount, {
      type: "purchase",
      ref_type: "product",
      ref_id: productId,
      note: `Buy ${product.title || productId}`,
    });
  } catch (e) {
    return jsonResponse({
      error: e.message || "Insufficient wallet balance",
      balance_usd: await getBalanceUsd(env, user.id),
    }, 402);
  }

  // Credit creator 80%
  try {
    await ensureUserWallet(env, product.creator_id);
    await adjustBalance(env, product.creator_id, creatorAmount, {
      type: "sale",
      ref_type: "product",
      ref_id: productId,
      note: "Creator 80% sale",
    });
  } catch (_) {}

  // Credit platform 20%
  try {
    await adjustBalance(env, PLATFORM_USER_ID, platformFee, {
      type: "fee",
      ref_type: "product",
      ref_id: productId,
      note: "Platform 20% fee",
    });
  } catch (_) {}

  try {
    await env.DB.prepare(
      `INSERT INTO purchases (
        id, buyer_id, product_id, creator_id, amount, currency, network,
        size, platform_fee, creator_amount, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'INTERNAL', ?, ?, ?, 'paid', ?, ?)`
    )
      .bind(
        purchaseId,
        user.id,
        product.id,
        product.creator_id,
        amount,
        product.currency || "USD",
        size,
        platformFee,
        creatorAmount,
        created,
        created
      )
      .run();
  } catch (e) {
    try {
      await env.DB.prepare(
        `INSERT INTO purchases (
          id, buyer_id, product_id, creator_id, amount, currency, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)`
      )
        .bind(purchaseId, user.id, product.id, product.creator_id, amount, product.currency || "USD", created)
        .run();
    } catch (e2) {
      return jsonResponse({
        error: "Purchase ledger failed",
        detail: String(e2.message || e2),
        balance_usd: await getBalanceUsd(env, user.id),
      }, 500);
    }
  }

  return jsonResponse({
    purchase: {
      id: purchaseId,
      product_id: product.id,
      amount,
      currency: product.currency || "USD",
      size,
      platform_fee: platformFee,
      creator_amount: creatorAmount,
      status: "paid",
      payment_method: "wallet_balance",
      created_at: created,
    },
    balance_usd: await getBalanceUsd(env, user.id),
  });
}

async function handleMyPurchases(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
  try {
    const result = await env.DB.prepare(
      `
      SELECT id, product_id, creator_id, amount, currency, network, size,
             platform_fee, creator_amount, status, tx_hash, created_at
      FROM purchases
      WHERE buyer_id = ?
      ORDER BY created_at DESC
      LIMIT 50
    `
    )
      .bind(user.id)
      .all();
    return jsonResponse({ purchases: result.results || [] });
  } catch (_) {
    return jsonResponse({ purchases: [] });
  }
}

async function handleConfirmPurchase(request, env) {
  // Admin/manual: mark paid with optional tx_hash (on-chain monitor later)
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const purchaseId = String(body.purchase_id || body.id || "").trim();
  const txHash = body.tx_hash ? String(body.tx_hash).slice(0, 128) : null;
  if (!purchaseId) return jsonResponse({ error: "purchase_id required" }, 400);

  const row = await env.DB.prepare(`SELECT * FROM purchases WHERE id = ?`)
    .bind(purchaseId)
    .first();
  if (!row) return jsonResponse({ error: "Purchase not found" }, 404);
  if (row.buyer_id !== user.id && user.role !== "admin") {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  const updated = nowIso();
  try {
    await env.DB.prepare(
      `UPDATE purchases SET status = 'paid', tx_hash = ?, updated_at = ? WHERE id = ?`
    )
      .bind(txHash, updated, purchaseId)
      .run();
  } catch (_) {
    await env.DB.prepare(
      `UPDATE purchases SET status = 'paid' WHERE id = ?`
    )
      .bind(purchaseId)
      .run();
  }

  return jsonResponse({
    purchase: { id: purchaseId, status: "paid", tx_hash: txHash },
  });
}



async function handleBuyMembership(request, env) {
  const user = await requireUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const plan = String(body.plan || "").toLowerCase();
  if (plan !== "plus" && plan !== "pro") {
    return jsonResponse({ error: "plan must be plus or pro" }, 400);
  }

  await ensureUserWallet(env, user.id);
  await ensurePlatformBalance(env);

  const price = MEMBERSHIP_PRICES[plan];
  const balance = await getBalanceUsd(env, user.id);
  if (balance < price) {
    return jsonResponse({
      error: "Insufficient wallet balance. Deposit to your PornhubX wallet first.",
      balance_usd: balance,
      required: price,
    }, 402);
  }

  try {
    await adjustBalance(env, user.id, -price, {
      type: "membership",
      ref_type: "plan",
      ref_id: plan,
      note: `Buy ${plan.toUpperCase()} membership`,
    });
    await adjustBalance(env, PLATFORM_USER_ID, price, {
      type: "membership_fee",
      ref_type: "plan",
      ref_id: plan,
      note: plan + ' membership',
    });
  } catch (e) {
    return jsonResponse({ error: e.message || "Payment failed" }, 402);
  }

  // Activate flags
  if (plan === "pro") {
    await env.DB.prepare(
      `UPDATE users SET plus_verified = 1, bro_verified = 1, updated_at = ? WHERE id = ?`
    )
      .bind(nowIso(), user.id)
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE users SET plus_verified = 1, updated_at = ? WHERE id = ?`
    )
      .bind(nowIso(), user.id)
      .run();
  }

  try {
    await env.DB.prepare(
      `INSERT INTO memberships (id, user_id, plan, created_at) VALUES (?, ?, ?, ?)`
    )
      .bind(id(), user.id, plan, nowIso())
      .run();
  } catch (_) {}

  const updated = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(user.id)
    .first();

  return jsonResponse({
    ok: true,
    plan,
    charged: price,
    balance_usd: await getBalanceUsd(env, user.id),
    user: publicUser(updated),
  });
}


export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();

      if (method === "OPTIONS") {
        return corsPreflight();
      }

      // ── Auth API ────────────────────────────────────────────────────────
      if (url.pathname === "/api/auth/register" && method === "POST") {
        return handleRegister(request, env);
      }
      if (url.pathname === "/api/auth/login" && method === "POST") {
        return handleLogin(request, env);
      }
      if (url.pathname === "/api/auth/logout" && method === "POST") {
        return handleLogout();
      }
      if (url.pathname === "/api/auth/me" && method === "GET") {
        return handleMe(request, env);
      }
      if (url.pathname === "/api/me" && method === "PATCH") {
        return handleUpdateMe(request, env);
      }
      if (url.pathname === "/api/me/wallet" && method === "GET") {
        return handleMyWallet(request, env);
      }
      if ((url.pathname === "/api/me/products" || url.pathname === "/api/me/products/") && method === "GET") {
        return handleMyProducts(request, env);
      }
      // Create listing (must be before generic /api/ 405)
      if ((url.pathname === "/api/products" || url.pathname === "/api/products/") && method === "POST") {
        return handleCreateProduct(request, env);
      }
      if (url.pathname.startsWith("/api/products/") && method === "DELETE") {
        const productId = decodeURIComponent(url.pathname.replace("/api/products/", "").replace(/\/$/, ""));
        return handleDeleteProduct(request, env, productId);
      }
      if ((url.pathname === "/api/upload/init" || url.pathname === "/api/upload/init/") && method === "POST") {
        return handleUploadInit(request, env);
      }
      if ((url.pathname === "/api/upload/part" || url.pathname === "/api/upload/part/") && method === "PUT") {
        return handleUploadPart(request, env);
      }
      if ((url.pathname === "/api/upload/complete" || url.pathname === "/api/upload/complete/") && method === "POST") {
        return handleUploadComplete(request, env);
      }
      if ((url.pathname === "/api/upload" || url.pathname === "/api/upload/") && method === "POST") {
        return handleMediaUpload(request, env);
      }
      if (url.pathname.startsWith("/media/") && (method === "GET" || method === "HEAD")) {
        const key = decodeURIComponent(url.pathname.replace(/^\/media\//, ""));
        return handleMediaGet(request, env, key);
      }
      if ((url.pathname === "/api/purchases" || url.pathname === "/api/purchases/") && method === "POST") {
        return handleCreatePurchase(request, env);
      }
      if ((url.pathname === "/api/membership/buy" || url.pathname === "/api/membership/buy/") && method === "POST") {
        return handleBuyMembership(request, env);
      }
      if ((url.pathname === "/api/purchases" || url.pathname === "/api/purchases/") && method === "GET") {
        return handleMyPurchases(request, env);
      }
      if ((url.pathname === "/api/purchases/confirm" || url.pathname === "/api/purchases/confirm/") && method === "POST") {
        return handleConfirmPurchase(request, env);
      }
      if ((url.pathname === "/api/subscribe" || url.pathname === "/api/subscribe/") && method === "POST") {
        return handleSubscribe(request, env);
      }

      // ── Public catalog API ──────────────────────────────────────────────
      if (url.pathname === "/api/health" && (method === "GET" || method === "HEAD")) {
        if (!env.DB) {
          return jsonResponse(
            { status: "error", application: "PornhubX", database: "missing" },
            500,
            method
          );
        }
        const connected = await getDatabaseHealth(env);
        return jsonResponse(
          {
            status: "ok",
            application: "PornhubX",
            database: connected ? "connected" : "disconnected",
          },
          200,
          method
        );
      }

      if (url.pathname === "/api/products" && (method === "GET" || method === "HEAD")) {
        if (!env.DB) return jsonResponse({ error: "D1 binding DB is missing" }, 500, method);
        const products = await getPublicProducts(env, url);
        return jsonResponse({ products, count: products.length }, 200, method);
      }

      if (url.pathname.startsWith("/api/products/") && (method === "GET" || method === "HEAD")) {
        if (!env.DB) return jsonResponse({ error: "D1 binding DB is missing" }, 500, method);
        const productId = decodeURIComponent(url.pathname.replace("/api/products/", ""));
        const product = await getPublicProductById(env, productId);
        if (!product) return jsonResponse({ error: "Product not found" }, 404, method);
        return jsonResponse({ product }, 200, method);
      }

      if (url.pathname === "/api/categories" && (method === "GET" || method === "HEAD")) {
        if (!env.DB) return jsonResponse({ error: "D1 binding DB is missing" }, 500, method);
        const categories = await getPublicCategories(env);
        return jsonResponse({ categories, count: categories.length }, 200, method);
      }

      if (url.pathname === "/api/creators" && (method === "GET" || method === "HEAD")) {
        if (!env.DB) return jsonResponse({ error: "D1 binding DB is missing" }, 500, method);
        const limit = Math.min(Number(url.searchParams.get("limit") || 20), 50);
        const creators = await getPublicCreators(env, limit);
        return jsonResponse({ creators, count: creators.length }, 200, method);
      }

      if (url.pathname.startsWith("/api/creators/") && (method === "GET" || method === "HEAD")) {
        if (!env.DB) return jsonResponse({ error: "D1 binding DB is missing" }, 500, method);
        const username = decodeURIComponent(url.pathname.replace("/api/creators/", ""));
        const creator = await getCreatorByUsername(env, username);
        if (!creator) return jsonResponse({ error: "Creator not found" }, 404, method);
        return jsonResponse({ creator: publicUser(creator) }, 200, method);
      }

      // Non-GET API → 405
      if (url.pathname.startsWith("/api/")) {
        return jsonResponse({ error: "Method not allowed" }, 405);
      }

      // ── Static / SPA (requires ASSETS binding) ──────────────────────────
      if (!env.ASSETS) {
        return new Response("ASSETS binding missing", { status: 500 });
      }

      if (url.pathname === "/privacy-policy" || url.pathname === "/privacy-policy/") {
        const policy = createPrivacyPolicyPage();
        return new Response(method === "HEAD" ? null : policy.body, {
          status: policy.status,
          headers: policy.headers,
        });
      }

      if (url.pathname === "/manifest.webmanifest") {
        const response = await env.ASSETS.fetch(request);
        if (!response.ok) return response;
        const headers = new Headers(response.headers);
        headers.set("content-type", "application/manifest+json; charset=utf-8");
        headers.set("cache-control", "no-cache");
        return new Response(method === "HEAD" ? null : response.body, {
          status: response.status,
          headers,
        });
      }

      if (url.pathname === "/sw.js") {
        const response = await env.ASSETS.fetch(request);
        if (!response.ok) return response;
        const headers = new Headers(response.headers);
        headers.set("content-type", "application/javascript; charset=utf-8");
        headers.set("cache-control", "no-cache");
        headers.set("service-worker-allowed", "/");
        return new Response(method === "HEAD" ? null : response.body, {
          status: response.status,
          headers,
        });
      }

      if (url.pathname === "/offline.html") {
        const offline = createOfflinePage();
        return new Response(method === "HEAD" ? null : offline.body, {
          status: offline.status,
          headers: offline.headers,
        });
      }

      if (
        (isSocialBot(request) || isSearchBot(request)) &&
        (url.pathname === "/" || url.pathname === "/index.html")
      ) {
        const preview = createHomePreview();
        return new Response(method === "HEAD" ? null : preview.body, {
          status: preview.status,
          headers: preview.headers,
        });
      }

      const isAppRoute = !url.pathname.includes(".") || url.pathname.endsWith("/");
      if (isAppRoute && (method === "GET" || method === "HEAD")) {
        const indexUrl = new URL("/index.html", url.origin);
        const response = await env.ASSETS.fetch(
          new Request(indexUrl, { method: "GET", headers: request.headers })
        );
        if (response.ok) {
          const headers = new Headers(response.headers);
          headers.set("content-type", "text/html; charset=utf-8");
          headers.set("cache-control", "no-cache");
          return new Response(method === "HEAD" ? null : response.body, {
            status: 200,
            headers,
          });
        }
      }

      return env.ASSETS.fetch(request);
    } catch (error) {
      return new Response(
        JSON.stringify({
          error: "Worker request failed",
          message: error.message,
        }),
        {
          status: 500,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "access-control-allow-origin": "*",
          },
        }
      );
    }
  },
};
