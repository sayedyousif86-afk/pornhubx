
const SUPABASE_URL = "https://vcfcardtfcsgtkntlwnq.supabase.co";
const SUPABASE_ANON_KEY =
  "sb_publishable__PZyreLqYj9n6LuUnv9n3Q_i5nYoiLG";

const HOME_OG_IMAGE = "https://vaypee.com/og-image.png";
const HOME_TITLE = "VAYPEE — The World in Motion";

const HOME_DESCRIPTION =
  "Discover what's happening on VAYPEE. Follow breaking news, trending topics, join conversations, share ideas, photos and videos with the world.";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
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
<link rel="canonical" href="https://vaypee.com/">
<link rel="manifest" href="https://vaypee.com/manifest.webmanifest">
<meta name="theme-color" content="#000000">
<meta name="robots" content="index,follow">
<meta property="og:type" content="website">
<meta property="og:site_name" content="VAYPEE">
<meta property="og:title" content="${escapeHtml(HOME_TITLE)}">
<meta property="og:description" content="${escapeHtml(HOME_DESCRIPTION)}">
<meta property="og:url" content="https://vaypee.com/">
<meta property="og:image" content="${HOME_OG_IMAGE}">
<meta property="og:image:secure_url" content="${HOME_OG_IMAGE}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="VAYPEE — The World in Motion">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(HOME_TITLE)}">
<meta name="twitter:description" content="${escapeHtml(HOME_DESCRIPTION)}">
<meta name="twitter:image" content="${HOME_OG_IMAGE}">
<meta name="twitter:image:alt" content="VAYPEE — The World in Motion">
</head>
<body>
<h1>VAYPEE — The World in Motion</h1>
<p>${escapeHtml(HOME_DESCRIPTION)}</p>
<a href="https://vaypee.com/">Visit VAYPEE</a>
<script>
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
</script>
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
<title>Privacy Policy — VAYPEE</title>
<meta name="description" content="Learn how VAYPEE collects, uses, stores and protects personal information.">
<link rel="canonical" href="https://vaypee.com/privacy-policy">
<style>
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: #000000;
  color: #e7e9ea;
  font-family: Arial, Helvetica, sans-serif;
  line-height: 1.7;
}
header {
  position: sticky;
  top: 0;
  background: rgba(0,0,0,0.94);
  border-bottom: 1px solid #252525;
  padding: 16px 20px;
}
.header-inner {
  max-width: 760px;
  margin: auto;
}
.brand {
  color: #ffffff;
  font-size: 23px;
  font-weight: 800;
  letter-spacing: 1px;
  text-decoration: none;
}
.brand span {
  color: #705CF6;
}
main {
  max-width: 760px;
  margin: 0 auto;
  padding: 38px 22px 70px;
}
h1 {
  color: #ffffff;
  font-size: 34px;
  line-height: 1.2;
  margin: 0 0 10px;
}
.updated {
  color: #71767b;
  font-size: 13px;
  margin-bottom: 30px;
}
h2 {
  color: #ffffff;
  font-size: 20px;
  margin-top: 34px;
  margin-bottom: 10px;
}
p, li {
  color: #c4c7cb;
  font-size: 15px;
}
ul {
  padding-left: 23px;
}
a {
  color: #9b8cff;
}
footer {
  border-top: 1px solid #252525;
  padding: 24px 20px;
  text-align: center;
  color: #71767b;
  font-size: 13px;
}
</style>
</head>
<body>
<header>
  <div class="header-inner">
    <a class="brand" href="/">VAY<span>PEE</span></a>
  </div>
</header>

<main>
<h1>Privacy Policy</h1>
<div class="updated">VAYPEE — The World in Motion</div>

<p>
VAYPEE respects your privacy. This Privacy Policy explains how information
is collected, used, stored and protected when you use the VAYPEE website
and application.
</p>

<h2>1. Information We Collect</h2>
<p>Depending on how you use VAYPEE, the following information may be processed:</p>
<ul>
<li><strong>Account information:</strong> Email address, username, display name and other profile information you choose to provide.</li>
<li><strong>User content:</strong> Text posts, photos, videos, replies and other content you upload or publish.</li>
<li><strong>Social activity:</strong> Likes, reposts, bookmarks, follows and interactions with other users.</li>
<li><strong>Messages:</strong> Private messages and related information necessary to deliver conversations.</li>
<li><strong>Technical information:</strong> Information such as device, browser, connection and service log data when necessary to operate, protect and troubleshoot the platform.</li>
</ul>

<h2>2. How We Use Information</h2>
<p>Information is used to:</p>
<ul>
<li>Create and manage user accounts.</li>
<li>Operate VAYPEE features and services.</li>
<li>Display profiles, posts and user-generated content.</li>
<li>Deliver messages, notifications and social interactions.</li>
<li>Personalize content discovery and the user experience.</li>
<li>Maintain platform security and prevent misuse.</li>
<li>Diagnose technical problems and improve the service.</li>
<li>Comply with applicable legal obligations.</li>
</ul>

<h2>3. Public Content and Visibility</h2>
<p>
Content you publish publicly, including posts, profile information and
public interactions, may be visible to other users and may be shared
outside VAYPEE.
</p>
<p>
Do not publish information that you intend to keep private. Private
messages are intended for the conversation participants, but users
should understand that no online communication system can guarantee
absolute security.
</p>

<h2>4. Private Messages</h2>
<p>
VAYPEE provides private messaging features. Message information is
processed to deliver conversations, maintain the messaging service
and protect the platform. Messages may be accessible to their intended
participants.
</p>

<h2>5. Cookies and Similar Technologies</h2>
<p>
VAYPEE and its supporting technologies may use necessary browser storage,
session technologies or similar mechanisms to support authentication,
remember settings and operate essential application features.
</p>

<h2>6. Service Providers</h2>
<p>
VAYPEE relies on third-party service providers to operate its services.
These include:
</p>
<ul>
<li><strong>Supabase:</strong> Backend infrastructure, authentication, database and file storage.</li>
<li><strong>Cloudflare:</strong> Website hosting, content delivery and related infrastructure services.</li>
</ul>
<p>
These providers may process information as necessary to provide their
services, subject to their applicable terms, privacy documentation
and contractual obligations.
</p>

<h2>7. Data Sharing</h2>
<p>
VAYPEE does not sell personal information. Information may be processed
or disclosed when necessary to operate the platform, work with service
providers, protect users and the service, comply with legal obligations,
or respond to valid legal requests.
</p>

<h2>8. Data Storage and Security</h2>
<p>
VAYPEE uses third-party infrastructure and security measures designed
to protect information. Communications with the platform use HTTPS
encryption. Access to protected information is governed by configured
authentication and database access controls.
</p>
<p>
No method of electronic storage or internet transmission is completely
secure. Absolute security cannot be guaranteed.
</p>

<h2>9. Data Retention</h2>
<p>
Information is retained for as long as reasonably necessary to provide
the service, maintain accounts and content, meet operational needs,
resolve disputes and comply with applicable legal obligations.
Retention periods may vary depending on the type of information and
the circumstances.
</p>

<h2>10. Your Privacy Rights</h2>
<p>
Depending on your location and applicable law, you may have rights to
request access to, correction of, deletion of or restriction of the
processing of your personal information. You may also have rights
relating to data portability or objection to certain processing.
</p>
<p>
You can manage certain profile information through the application.
For other privacy-related requests, use the available VAYPEE support
channel.
</p>

<h2>11. International Data Processing</h2>
<p>
Because VAYPEE uses third-party infrastructure providers, information
may be processed in countries other than the country where you live.
Where required, appropriate safeguards are intended to apply to
international data transfers in accordance with applicable law.
</p>

<h2>12. Children's Privacy</h2>
<p>
VAYPEE is not intended for children who are below the minimum age
permitted to use the service under applicable law. We do not knowingly
seek to collect personal information from children who are not
permitted to use the platform.
</p>

<h2>13. Changes to This Policy</h2>
<p>
This Privacy Policy may be updated as VAYPEE develops its features
or as legal requirements change. The latest version will be published
on this page.
</p>

<h2>14. Contact and Privacy Requests</h2>
<p>
For privacy questions or requests, use the support channel made
available through VAYPEE.
</p>

</main>

<footer>
© VAYPEE — The World in Motion.
</footer>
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

async function getPost(id) {
  const params = new URLSearchParams({
    id: `eq.${id}`,
    select: "id,user_id,content,media_url,media_type,created_at",
    limit: "1",
  });

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/posts?${params}`,
    {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
    }
  );

  if (!response.ok) return null;

  const posts = await response.json();
  return posts[0] || null;
}

async function getProfile(userId) {
  const params = new URLSearchParams({
    id: `eq.${userId}`,
    select: "username,display_name",
    limit: "1",
  });

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?${params}`,
    {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
    }
  );

  if (!response.ok) return null;

  const profiles = await response.json();
  return profiles[0] || null;
}

async function createPostPreview(post, profile, url) {
  const name = profile?.display_name || "VAYPEE User";
  const username = profile?.username || "user";
  const title = `${name} (@${username}) on VAYPEE`;
  const description = post.content || "View this post on VAYPEE.";
  const mediaUrl = post.media_url || "";

  const isImage =
    mediaUrl &&
    (/image|photo/i.test(post.media_type || "") ||
      /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(mediaUrl));

  const isVideo =
    mediaUrl && /video/i.test(post.media_type || "");

  const previewImage = isImage ? mediaUrl : HOME_OG_IMAGE;

  const imageTags = `
<meta property="og:image" content="${escapeHtml(previewImage)}">
<meta property="og:image:secure_url" content="${escapeHtml(previewImage)}">
<meta property="og:image:alt" content="${escapeHtml(title)}">
<meta name="twitter:image" content="${escapeHtml(previewImage)}">
<meta name="twitter:image:alt" content="${escapeHtml(title)}">
`;

  const videoTags = isVideo
    ? `
<meta property="og:video" content="${escapeHtml(mediaUrl)}">
<meta property="og:video:secure_url" content="${escapeHtml(mediaUrl)}">
<meta property="og:video:type" content="video/mp4">
`
    : "";

  const card = isImage || isVideo
    ? "summary_large_image"
    : "summary";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="VAYPEE">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url.href)}">
<meta name="twitter:card" content="${card}">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
${imageTags}
${videoTags}
<meta http-equiv="refresh" content="0;url=${escapeHtml(url.href)}">
</head>
<body>
<p>View this post on <a href="${escapeHtml(url.href)}">VAYPEE</a>.</p>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=60",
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
<meta name="theme-color" content="#000000">
<title>VAYPEE — You're Offline</title>
<style>
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: #000000;
  color: #ffffff;
  font-family: Arial, sans-serif;
  text-align: center;
}
main { max-width: 420px; }
img {
  width: 76px;
  height: 76px;
  margin-bottom: 24px;
}
h1 {
  font-size: 30px;
  margin-bottom: 12px;
}
p {
  color: #a1a1aa;
  line-height: 1.6;
  margin-bottom: 28px;
}
button {
  border: 0;
  border-radius: 24px;
  padding: 14px 28px;
  background: #705CF6;
  color: white;
  font-size: 16px;
  font-weight: bold;
  cursor: pointer;
}
</style>
</head>
<body>
<main>
<img src="/icon-192.png" alt="VAYPEE">
<h1>You're offline</h1>
<p>Your connection is unavailable right now. Reconnect to continue exploring VAYPEE.</p>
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

      // Privacy policy page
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

      // Explicit offline page
      if (url.pathname === "/offline.html") {
        const offline = createOfflinePage();

        return new Response(
          method === "HEAD" ? null : offline.body,
          {
            status: 200,
            headers: offline.headers,
          }
        );
      }

      const socialBot = isSocialBot(request);
      const searchBot = isSearchBot(request);

      // Homepage SEO preview
      if (
        (socialBot || searchBot) &&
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

      // Individual post sharing preview
      const match = url.pathname.match(/^\/post\/([^/]+)\/?$/);

      if (match && socialBot) {
        let postId;

        try {
          postId = decodeURIComponent(match[1]);
        } catch (_) {
          postId = "";
        }

        if (postId) {
          const post = await getPost(postId);

          if (post) {
            const profile = await getProfile(post.user_id);
            const preview = await createPostPreview(
              post,
              profile,
              url
            );

            return new Response(
              method === "HEAD" ? null : preview.body,
              {
                status: preview.status,
                headers: preview.headers,
              }
            );
          }
        }
      }

      // Normal VAYPEE app routes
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
      return new Response(`Worker error: ${error.message}`, {
        status: 500,
        headers: {
          "content-type": "text/plain",
        },
      });
    }
  },
};

