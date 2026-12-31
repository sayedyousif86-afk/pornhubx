
const SITE_URL = "https://pornhubx.live";
const SITE_NAME = "PornhubX";
const HOME_TITLE = "PornhubX — Premium Creator Content";
const HOME_DESCRIPTION =
  "Discover creators, explore photos and videos, and access premium digital content on PornhubX.";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function jsonResponse(data, status = 200, method = "GET") {
  return new Response(
    method === "HEAD" ? null : JSON.stringify(data),
    {
      status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    }
  );
}

function isSocialBot(request) {
  const ua = request.headers.get("user-agent") || "";
  return /facebookexternalhit|Facebot|Twitterbot|WhatsApp|LinkedInBot|Slackbot|TelegramBot|Discordbot|Pinterest|SkypeUriPreview/i.test(ua);
}

function isSearchBot(request) {
  const ua = request.headers.get("user-agent") || "";
  return /Googlebot|Google-InspectionTool|GoogleOther|Bingbot|BingPreview|DuckDuckBot|YandexBot|Baiduspider|Applebot|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|PerplexityBot|Bytespider|Meta-ExternalAgent|Meta-ExternalFetcher|Amazonbot|cohere-ai/i.test(ua);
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
body {
  margin: 0;
  background: #000;
  color: #eee;
  font-family: Arial, Helvetica, sans-serif;
  line-height: 1.7;
}
header {
  background: #090909;
  border-bottom: 1px solid #292929;
  padding: 18px 22px;
}
.brand {
  max-width: 760px;
  margin: auto;
  color: #fff;
  font-size: 23px;
  font-weight: 800;
  text-decoration: none;
}
main {
  max-width: 760px;
  margin: auto;
  padding: 38px 22px 70px;
}
h1, h2 { color: #fff; }
h1 { font-size: 32px; line-height: 1.2; }
h2 { font-size: 20px; margin-top: 32px; }
p, li { color: #c4c4c4; font-size: 15px; }
a { color: #ff8a32; }
footer {
  border-top: 1px solid #292929;
  padding: 24px;
  text-align: center;
  color: #888;
  font-size: 13px;
}
</style>
</head>
<body>
<header>
  <div class="brand">PornhubX</div>
</header>
<main>
<h1>Privacy Policy</h1>
<p>Last updated: December 31, 2026</p>

<p>
This Privacy Policy explains how PornhubX processes information
when people visit or use the PornhubX website and services.
</p>

<h2>1. Age restriction</h2>
<p>
PornhubX is intended only for adults aged 18 or older, or the
higher minimum age required by applicable law. We do not permit
children to use the platform.
</p>

<h2>2. Information we process</h2>
<ul>
<li>Account information, such as email address, username and profile details.</li>
<li>Content uploaded by creators, including photos, videos and descriptions.</li>
<li>Purchases, subscription records and transaction references.</li>
<li>Creator earnings and payout records.</li>
<li>Verification information where required.</li>
<li>Technical, device, browser and security logs.</li>
<li>Reports, moderation records and support requests.</li>
</ul>

<h2>3. How information is used</h2>
<p>
Information may be used to operate accounts, display content,
process purchases and subscriptions, calculate creator earnings,
deliver platform features, prevent fraud, enforce platform rules,
protect users and comply with legal obligations.
</p>

<h2>4. Public content</h2>
<p>
Creator profiles and content marked public may be visible to
visitors and may be shared outside the platform. Do not publish
information you intend to keep private.
</p>

<h2>5. Payments and blockchain transactions</h2>
<p>
Where cryptocurrency payments are supported, transaction
information such as wallet addresses, transaction identifiers,
network and payment amounts may be processed to verify purchases
and record creator earnings. Blockchain transactions may be
publicly viewable on their respective networks.
</p>

<h2>6. Cookies and browser storage</h2>
<p>
Necessary cookies or browser storage may be used for authentication,
security, session management and essential website functionality.
</p>

<h2>7. Infrastructure providers</h2>
<p>
PornhubX uses Cloudflare services for website delivery and
infrastructure, including Workers, D1 and R2 where configured.
Other service providers may be used for payments, identity checks,
security or operational services.
</p>

<h2>8. Sharing information</h2>
<p>
Information may be shared with service providers when necessary
to operate the platform, with other users when you publish public
content, or when disclosure is required to protect users, enforce
our rules or comply with applicable law.
</p>

<h2>9. Data security and retention</h2>
<p>
We use reasonable technical and organizational safeguards to
protect information. No internet transmission or storage system
can guarantee absolute security. Information is retained for as
long as reasonably necessary for platform operations, security,
disputes and legal obligations.
</p>

<h2>10. Your rights</h2>
<p>
Depending on applicable law, you may have rights to access,
correct, delete or obtain a copy of personal information.
Requests can be submitted through the support channel made
available by PornhubX.
</p>

<h2>11. International processing</h2>
<p>
Information may be processed in countries where our infrastructure
and service providers operate, subject to applicable legal
requirements and safeguards.
</p>

<h2>12. Changes to this policy</h2>
<p>
This policy may be updated as the platform and its services
develop. The latest version will be published on this page.
</p>

<h2>13. Contact</h2>
<p>
For privacy questions or requests, use the support channel
provided on the PornhubX website.
</p>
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
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}

function createOfflinePage() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#000000">
<title>PornhubX — Offline</title>
<style>
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: #000;
  color: #fff;
  font-family: Arial, sans-serif;
  text-align: center;
}
main { max-width: 420px; }
p { color: #aaa; line-height: 1.6; }
button {
  border: 0;
  border-radius: 24px;
  padding: 14px 28px;
  background: #f97316;
  color: #fff;
  font-size: 16px;
  font-weight: bold;
}
</style>
</head>
<body>
<main>
<h1>PornhubX</h1>
<h2>You're offline</h2>
<p>Your connection is unavailable. Reconnect and try again.</p>
<button onclick="window.location.reload()">Try again</button>
</main>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
    },
  });
}

async function getDatabaseHealth(env) {
  if (!env.DB) {
    throw new Error("D1 binding DB is missing");
  }

  const result = await env.DB
    .prepare("SELECT 1 AS connected")
    .first();

  return result?.connected === 1;
}

async function getPublicProducts(env, url) {
  const requestedLimit = Number(url.searchParams.get("limit") || 20);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(Math.floor(requestedLimit), 1), 50)
    : 20;

  const result = await env.DB.prepare(`
    SELECT
      id,
      creator_id,
      title,
      description,
      product_type,
      price,
      currency,
      thumbnail_key,
      preview_key,
      created_at
    FROM products
    WHERE status = 'active'
      AND visibility = 'public'
    ORDER BY created_at DESC
    LIMIT ?
  `).bind(limit).all();

  return result.results || [];
}

async function getPublicCategories(env) {
  const result = await env.DB.prepare(`
    SELECT id, name, slug, description, image_key
    FROM categories
    WHERE status = 'active'
    ORDER BY sort_order ASC, name ASC
  `).all();

  return result.results || [];
}

export default {
  async fetch(request, env) {
    try {
      if (!env.ASSETS) {
        return new Response("ASSETS binding missing", {
          status: 500,
        });
      }

      const url = new URL(request.url);
      const method = request.method.toUpperCase();

      if (method !== "GET" && method !== "HEAD") {
        return env.ASSETS.fetch(request);
      }

      // Database connection test
      if (url.pathname === "/api/health") {
        const connected = await getDatabaseHealth(env);

        return jsonResponse({
          status: "ok",
          application: "PornhubX",
          database: connected ? "connected" : "disconnected",
        }, 200, method);
      }

      // Public product listing
      if (url.pathname === "/api/products") {
        if (!env.DB) {
          return jsonResponse({
            error: "D1 binding DB is missing",
          }, 500, method);
        }

        const products = await getPublicProducts(env, url);

        return jsonResponse({
          products,
          count: products.length,
        }, 200, method);
      }

      // Public category listing
      if (url.pathname === "/api/categories") {
        if (!env.DB) {
          return jsonResponse({
            error: "D1 binding DB is missing",
          }, 500, method);
        }

        const categories = await getPublicCategories(env);

        return jsonResponse({
          categories,
          count: categories.length,
        }, 200, method);
      }

      // Privacy policy
      if (
        url.pathname === "/privacy-policy" ||
        url.pathname === "/privacy-policy/"
      ) {
        const policy = createPrivacyPolicyPage();

        return new Response(
          method === "HEAD" ? null : policy.body,
          {
            status: policy.status,
            headers: policy.headers,
          }
        );
      }

      // PWA manifest
      if (url.pathname === "/manifest.webmanifest") {
        const response = await env.ASSETS.fetch(request);
        if (!response.ok) return response;

        const headers = new Headers(response.headers);
        headers.set(
          "content-type",
          "application/manifest+json; charset=utf-8"
        );
        headers.set("cache-control", "no-cache");

        return new Response(
          method === "HEAD" ? null : response.body,
          { status: response.status, headers }
        );
      }

      // PWA service worker
      if (url.pathname === "/sw.js") {
        const response = await env.ASSETS.fetch(request);
        if (!response.ok) return response;

        const headers = new Headers(response.headers);
        headers.set(
          "content-type",
          "application/javascript; charset=utf-8"
        );
        headers.set("cache-control", "no-cache");
        headers.set("service-worker-allowed", "/");

        return new Response(
          method === "HEAD" ? null : response.body,
          { status: response.status, headers }
        );
      }

      // Offline page
      if (url.pathname === "/offline.html") {
        const offline = createOfflinePage();

        return new Response(
          method === "HEAD" ? null : offline.body,
          {
            status: offline.status,
            headers: offline.headers,
          }
        );
      }

      // Homepage metadata for search and social crawlers
      if (
        (isSocialBot(request) || isSearchBot(request)) &&
        (url.pathname === "/" || url.pathname === "/index.html")
      ) {
        const preview = createHomePreview();

        return new Response(
          method === "HEAD" ? null : preview.body,
          {
            status: preview.status,
            headers: preview.headers,
          }
        );
      }

      // React single-page application routes
      const isAppRoute =
        !url.pathname.includes(".") ||
        url.pathname.endsWith("/");

      if (isAppRoute) {
        const indexUrl = new URL("/index.html", url.origin);

        const response = await env.ASSETS.fetch(
          new Request(indexUrl, {
            method: "GET",
            headers: request.headers,
          })
        );

        if (response.ok) {
          const headers = new Headers(response.headers);
          headers.set("content-type", "text/html; charset=utf-8");
          headers.set("cache-control", "no-cache");

          return new Response(
            method === "HEAD" ? null : response.body,
            { status: 200, headers }
          );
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
          },
        }
      );
    }
  },
};
