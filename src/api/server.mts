import { createOAuth2Client } from "../auth/oauth.mjs";
import { unsubscribeFromChannel } from "./unsubscribe.mjs";
import { blockVideo, blockChannel, setCategoryOverride, getBlocked, getCategoryOverrides, unblock, markAsShort } from "../data/preferences.mjs";
import { saveRating, getRecentRatings, getRatingStats, ensureDb, getAllRatings } from "../data/db.mjs";
import { logger } from "../config/logger.mjs";
import { env } from "../env.mjs";

const TELEGRAM_API = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}`;
const PORT = 3457;

const CATEGORY_HIERARCHY: Record<string, { emoji: string; subs: string[] }> = {
  "Technology": {
    emoji: "💻",
    subs: ["AI & LLMs", "Development", "Design Patterns", "Cloud & Infrastructure", "Developer Tools", "Cybersecurity", "Tech News", "Database", "Raspberry Pi & Hardware", "Data & Analytics"],
  },
  "Sports": {
    emoji: "🏈",
    subs: ["Football", "Basketball", "Baseball", "Soccer", "MMA/Boxing", "Golf", "Tennis", "Olympics", "Sports News", "Fantasy Sports"],
  },
  "Creative": {
    emoji: "🎨",
    subs: ["Woodworking", "DIY", "Art", "Photography", "Music", "Gardening"],
  },
  "Gaming": {
    emoji: "🎮",
    subs: ["Reviews", "Walkthroughs", "Esports", "Game Dev", "Commentary"],
  },
  "Lifestyle": {
    emoji: "🏠",
    subs: ["Cooking", "Fitness", "Health", "Fashion", "Travel", "Vlog", "Pets"],
  },
  "Finance": {
    emoji: "💰",
    subs: ["Investing", "Real Estate", "Crypto", "Personal Finance", "Markets"],
  },
  "Education": {
    emoji: "📚",
    subs: ["Science", "History", "Language", "Math", "Career"],
  },
  "Entertainment": {
    emoji: "🎬",
    subs: ["Comedy", "Podcast", "News", "Commentary", "Film", "TV", "Reaction"],
  },
};

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pageShell(title: string, body: string): Response {
  return new Response(
    `<!DOCTYPE html>
<html><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, sans-serif; background: #0f0f0f; color: #e1e1e1; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; }
  .card { background: #1a1a1a; border-radius: 12px; padding: 32px; max-width: 480px; width: 90%; }
  h2 { margin: 0 0 8px; color: #fff; }
  .subtitle { color: #888; font-size: 13px; margin: 0 0 20px; }
  .btn { display: inline-block; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600; margin: 4px; font-size: 14px; }
  .btn-danger { background: #ff4444; color: #fff; }
  .btn-warn { background: #ff8800; color: #fff; }
  .btn-primary { background: #3ea6ff; color: #000; }
  .btn-cancel { background: #333; color: #aaa; }
  .btn-sm { padding: 6px 14px; font-size: 12px; }
  .success { color: #4caf50; }
  .cat-grid { display: flex; flex-wrap: wrap; gap: 6px; margin: 16px 0; }
  .cat-btn { padding: 8px 14px; background: #252525; border: 1px solid #333; border-radius: 6px; color: #ccc; text-decoration: none; font-size: 13px; transition: background 0.15s; }
  .cat-btn:hover { background: #3ea6ff; color: #000; border-color: #3ea6ff; }
  .info { font-size: 12px; color: #555; margin-top: 16px; }
</style></head>
<body><div class="card">${body}</div></body></html>`,
    { headers: { "Content-Type": "text/html" } },
  );
}

async function notifyTelegram(message: string): Promise<void> {
  try {
    await fetch(`${TELEGRAM_API}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: "HTML",
      }),
    });
  } catch (err) {
    logger.warn(`Telegram notification failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function handleUnsubscribe(url: URL): Response | Promise<Response> {
  const channelId = url.searchParams.get("channelId");
  const channelName = url.searchParams.get("channelName") ?? "this channel";
  const confirm = url.searchParams.get("confirm");

  if (!channelId) {
    return new Response("Missing channelId", { status: 400 });
  }

  if (confirm !== "yes") {
    return pageShell("Unsubscribe", `
      <h2>Unsubscribe?</h2>
      <p class="subtitle">Are you sure you want to unsubscribe from <strong>${escapeHtml(decodeURIComponent(channelName))}</strong>?</p>
      <a href="/unsubscribe?channelId=${escapeHtml(channelId)}&channelName=${escapeHtml(encodeURIComponent(channelName))}&confirm=yes" class="btn btn-danger">Yes, Unsubscribe</a>
      <a href="javascript:window.close()" class="btn btn-cancel">Cancel</a>
    `);
  }

  return (async () => {
    try {
      const auth = createOAuth2Client();
      const result = await unsubscribeFromChannel(auth, channelId);
      if (result.success) {
        await notifyTelegram(`🚫 Unsubscribed from <b>${result.channelTitle}</b>`);
        return pageShell("Unsubscribed", `
          <h2 class="success">Unsubscribed</h2>
          <p class="subtitle">You've been unsubscribed from <strong>${escapeHtml(result.channelTitle)}</strong>.</p>
          <p class="info">You can close this tab.</p>
        `);
      }
      return new Response("Subscription not found", { status: 404 });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Unsubscribe failed: ${message}`);
      return new Response(`Failed: ${message}`, { status: 500 });
    }
  })();
}

function handleRecategorize(url: URL): Response | Promise<Response> {
  const videoId = url.searchParams.get("videoId");
  const videoTitle = decodeURIComponent(url.searchParams.get("videoTitle") ?? "");
  const channelTitle = decodeURIComponent(url.searchParams.get("channelTitle") ?? "");
  const currentCategory = decodeURIComponent(url.searchParams.get("currentCategory") ?? "");
  const newCategory = url.searchParams.get("newCategory");

  if (!videoId) {
    return new Response("Missing videoId", { status: 400 });
  }

  if (!newCategory) {
    const sections = Object.entries(CATEGORY_HIERARCHY).map(([parent, { emoji, subs }]) => {
      const subButtons = subs.map((sub) => {
        const fullCategory = `${parent} > ${sub}`;
        if (fullCategory === currentCategory) return "";
        const params = new URLSearchParams({
          videoId,
          videoTitle: encodeURIComponent(videoTitle),
          channelTitle: encodeURIComponent(channelTitle),
          currentCategory: encodeURIComponent(currentCategory),
          newCategory: fullCategory,
        });
        return `<a href="/recategorize?${params.toString()}" class="cat-btn">${escapeHtml(sub)}</a>`;
      }).filter(Boolean).join("");

      return `
        <div style="margin-bottom:16px;">
          <div style="font-size:14px;font-weight:600;color:#fff;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid #333;">
            ${emoji} ${escapeHtml(parent)}
          </div>
          <div class="cat-grid">${subButtons}</div>
        </div>`;
    }).join("");

    return pageShell("Recategorize", `
      <h2>Recategorize Video</h2>
      <p class="subtitle"><strong>${escapeHtml(videoTitle)}</strong><br/>${escapeHtml(channelTitle)} &bull; Currently: <em>${escapeHtml(currentCategory)}</em></p>
      <p style="color:#aaa;font-size:13px;margin-bottom:12px;">Select the correct category:</p>
      <div style="margin-bottom:16px;">
        <div style="font-size:14px;font-weight:600;color:#fff;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid #333;">
          ⚡ Mark as Short
        </div>
        <div class="cat-grid">
          <a href="/recategorize?videoId=${escapeHtml(videoId)}&videoTitle=${escapeHtml(encodeURIComponent(videoTitle))}&channelTitle=${escapeHtml(encodeURIComponent(channelTitle))}&currentCategory=${escapeHtml(encodeURIComponent(currentCategory))}&newCategory=SHORT" class="cat-btn" style="background:#ff8800;color:#000;border-color:#ff8800;">This is a Short</a>
        </div>
      </div>
      ${sections}
      <p class="info">This helps improve future categorization.</p>
    `);
  }

  return (async () => {
    if (newCategory === "SHORT") {
      await markAsShort(videoId, videoTitle, channelTitle);
      await notifyTelegram(`⚡ Marked as Short: <b>${videoTitle}</b>`);

      return pageShell("Marked as Short", `
        <h2 class="success">Marked as Short</h2>
        <p class="subtitle"><strong>${escapeHtml(videoTitle)}</strong></p>
        <p style="color:#aaa;">This video will appear in the Shorts section in future digests.</p>
        <p class="info">If 3+ videos from this channel are marked as Shorts, all their videos will auto-detect as Shorts. You can close this tab.</p>
      `);
    }

    await setCategoryOverride(videoId, videoTitle, channelTitle, currentCategory, newCategory);
    await notifyTelegram(`🏷️ Recategorized: <b>${videoTitle}</b>\n${currentCategory} → ${newCategory}`);

    return pageShell("Recategorized", `
      <h2 class="success">Category Updated</h2>
      <p class="subtitle"><strong>${escapeHtml(videoTitle)}</strong></p>
      <p style="color:#aaa;">${escapeHtml(currentCategory)} → <strong style="color:#3ea6ff;">${escapeHtml(newCategory)}</strong></p>
      <p class="info">Future videos from this channel may use this category. You can close this tab.</p>
    `);
  })();
}

function handleBlock(url: URL): Response | Promise<Response> {
  const videoId = url.searchParams.get("videoId");
  const channelId = url.searchParams.get("channelId");
  const title = decodeURIComponent(url.searchParams.get("title") ?? "");
  const channelTitle = decodeURIComponent(url.searchParams.get("channelTitle") ?? "");
  const type = url.searchParams.get("type") as "video" | "channel" | null;

  if (!videoId && !channelId) {
    return new Response("Missing videoId or channelId", { status: 400 });
  }

  if (!type) {
    return pageShell("Block Content", `
      <h2>Block Content</h2>
      <p class="subtitle"><strong>${escapeHtml(title)}</strong><br/>${escapeHtml(channelTitle)}</p>
      <p style="color:#aaa;font-size:13px;margin-bottom:16px;">What would you like to block?</p>
      <div>
        <a href="/block?videoId=${escapeHtml(videoId ?? "")}&title=${escapeHtml(encodeURIComponent(title))}&channelTitle=${escapeHtml(encodeURIComponent(channelTitle))}&type=video&confirm=yes" class="btn btn-warn" style="display:block;text-align:center;margin-bottom:8px;">
          🚫 Block This Video<br/><span style="font-size:11px;font-weight:400;">Won't appear in future digests</span>
        </a>
        <a href="/block?channelId=${escapeHtml(channelId ?? "")}&title=${escapeHtml(encodeURIComponent(title))}&channelTitle=${escapeHtml(encodeURIComponent(channelTitle))}&type=channel&confirm=yes" class="btn btn-danger" style="display:block;text-align:center;">
          ⛔ Block Entire Channel<br/><span style="font-size:11px;font-weight:400;">No videos from ${escapeHtml(channelTitle)} in future digests</span>
        </a>
      </div>
      <div style="margin-top:12px;text-align:center;">
        <a href="javascript:window.close()" class="btn btn-cancel btn-sm">Cancel</a>
      </div>
    `);
  }

  return (async () => {
    if (type === "video" && videoId) {
      await blockVideo(videoId, title);
      await notifyTelegram(`🚫 Blocked video: <b>${title}</b>`);
      return pageShell("Blocked", `
        <h2 class="success">Video Blocked</h2>
        <p class="subtitle"><strong>${escapeHtml(title)}</strong> won't appear in future digests.</p>
        <p class="info">You can close this tab.</p>
      `);
    }

    if (type === "channel" && channelId) {
      await blockChannel(channelId, channelTitle);
      await notifyTelegram(`⛔ Blocked channel: <b>${channelTitle}</b>`);
      return pageShell("Channel Blocked", `
        <h2 class="success">Channel Blocked</h2>
        <p class="subtitle">No videos from <strong>${escapeHtml(channelTitle)}</strong> will appear in future digests.</p>
        <p class="info">You can close this tab.</p>
      `);
    }

    return new Response("Invalid request", { status: 400 });
  })();
}

async function handleManage(_url: URL): Promise<Response> {
  const blocked = await getBlocked();
  const overrides = await getCategoryOverrides();

  const blockedRows = blocked.length > 0
    ? blocked.map((b) => `
        <tr>
          <td style="padding:6px 8px;">${escapeHtml(b.title)}</td>
          <td style="padding:6px 8px;color:#666;">${b.type}</td>
          <td style="padding:6px 8px;color:#555;font-size:11px;">${new Date(b.blockedAt).toLocaleDateString()}</td>
          <td style="padding:6px 8px;"><a href="/unblock?id=${escapeHtml(b.id)}" class="btn btn-cancel btn-sm">Unblock</a></td>
        </tr>`).join("")
    : '<tr><td colspan="4" style="padding:12px;color:#555;text-align:center;">No blocked items</td></tr>';

  const overrideRows = overrides.length > 0
    ? overrides.slice(-20).reverse().map((o) => `
        <tr>
          <td style="padding:6px 8px;font-size:12px;">${escapeHtml(o.videoTitle.slice(0, 50))}</td>
          <td style="padding:6px 8px;color:#666;font-size:12px;">${escapeHtml(o.originalCategory)}</td>
          <td style="padding:6px 8px;color:#3ea6ff;font-size:12px;">${escapeHtml(o.correctedCategory)}</td>
        </tr>`).join("")
    : '<tr><td colspan="3" style="padding:12px;color:#555;text-align:center;">No overrides yet</td></tr>';

  return pageShell("Manage Preferences", `
    <h2>Manage Preferences</h2>
    <h3 style="color:#aaa;font-size:14px;margin:20px 0 8px;">Blocked (${blocked.length})</h3>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead><tr style="border-bottom:1px solid #333;">
        <th style="text-align:left;padding:6px 8px;color:#666;">Name</th>
        <th style="text-align:left;padding:6px 8px;color:#666;">Type</th>
        <th style="text-align:left;padding:6px 8px;color:#666;">Date</th>
        <th></th>
      </tr></thead>
      <tbody>${blockedRows}</tbody>
    </table>

    <h3 style="color:#aaa;font-size:14px;margin:20px 0 8px;">Recent Overrides (${overrides.length})</h3>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead><tr style="border-bottom:1px solid #333;">
        <th style="text-align:left;padding:6px 8px;color:#666;">Video</th>
        <th style="text-align:left;padding:6px 8px;color:#666;">Was</th>
        <th style="text-align:left;padding:6px 8px;color:#666;">Now</th>
      </tr></thead>
      <tbody>${overrideRows}</tbody>
    </table>
  `);
}

async function handleUnblock(url: URL): Promise<Response> {
  const id = url.searchParams.get("id");
  if (!id) return new Response("Missing id", { status: 400 });

  const success = await unblock(id);
  if (success) {
    return pageShell("Unblocked", `
      <h2 class="success">Unblocked</h2>
      <p class="subtitle">This item will appear in future digests again.</p>
      <p><a href="/manage" class="btn btn-primary btn-sm">Back to Preferences</a></p>
    `);
  }
  return new Response("Item not found", { status: 404 });
}

const RATING_LABELS: Record<number, { emoji: string; label: string; color: string }> = {
  4: { emoji: "🔥", label: "Must Watch", color: "#ff4444" },
  3: { emoji: "👍", label: "Good", color: "#4caf50" },
  2: { emoji: "😐", label: "Meh", color: "#888" },
  1: { emoji: "👎", label: "Skip", color: "#555" },
};

function handleRate(url: URL): Response | Promise<Response> {
  const videoId = url.searchParams.get("videoId");
  const title = decodeURIComponent(url.searchParams.get("title") ?? "");
  const channelId = url.searchParams.get("channelId") ?? "";
  const channelTitle = decodeURIComponent(url.searchParams.get("channelTitle") ?? "");
  const parentCategory = decodeURIComponent(url.searchParams.get("parentCategory") ?? "");
  const subCategory = decodeURIComponent(url.searchParams.get("subCategory") ?? "");
  const rating = url.searchParams.get("rating");

  if (!videoId) {
    return new Response("Missing videoId", { status: 400 });
  }

  if (!rating) {
    const buttons = Object.entries(RATING_LABELS)
      .sort(([a], [b]) => Number(b) - Number(a))
      .map(([val, { emoji, label, color }]) => {
        const params = new URLSearchParams({
          videoId,
          title: encodeURIComponent(title),
          channelId,
          channelTitle: encodeURIComponent(channelTitle),
          parentCategory: encodeURIComponent(parentCategory),
          subCategory: encodeURIComponent(subCategory),
          rating: val,
        });
        return `<a href="/rate?${params.toString()}" class="btn" style="background:${color};color:#fff;display:block;text-align:center;margin-bottom:8px;font-size:16px;">${emoji} ${escapeHtml(label)}</a>`;
      })
      .join("");

    return pageShell("Rate Video", `
      <h2>Rate This Video</h2>
      <p class="subtitle"><strong>${escapeHtml(title)}</strong><br/>${escapeHtml(channelTitle)} &bull; ${escapeHtml(parentCategory)} &gt; ${escapeHtml(subCategory)}</p>
      <p style="color:#aaa;font-size:13px;margin-bottom:12px;">How interested are you?</p>
      ${buttons}
      <p class="info">Ratings help rank future digests by your interests.</p>
    `);
  }

  const ratingNum = Number(rating);
  if (ratingNum < 1 || ratingNum > 4) {
    return new Response("Invalid rating", { status: 400 });
  }

  saveRating({ videoId, title, channelId, channelTitle, parentCategory, subCategory, rating: ratingNum });

  // Redirect back to digest — badge will show on the rated video
  return new Response(null, {
    status: 302,
    headers: { "Location": `/digest#v-${videoId}` },
  });
}

function handleRatingStats(): Response {
  const stats = getRatingStats();
  const recent = getRecentRatings(30);

  const rows = recent.map((r) => {
    const { emoji } = RATING_LABELS[r.rating] ?? { emoji: "?" };
    return `<tr>
      <td style="padding:4px 8px;font-size:12px;">${emoji}</td>
      <td style="padding:4px 8px;font-size:12px;">${escapeHtml(r.title.slice(0, 50))}</td>
      <td style="padding:4px 8px;font-size:12px;color:#888;">${escapeHtml(r.channelTitle)}</td>
      <td style="padding:4px 8px;font-size:12px;color:#555;">${escapeHtml(r.parentCategory)} &gt; ${escapeHtml(r.subCategory)}</td>
    </tr>`;
  }).join("");

  return pageShell("Rating Stats", `
    <h2>Your Interest Profile</h2>
    <div style="display:flex;gap:16px;margin:16px 0;">
      <div style="background:#1a1a1a;padding:12px 16px;border-radius:8px;text-align:center;flex:1;">
        <div style="font-size:24px;font-weight:700;color:#3ea6ff;">${stats.totalRatings}</div>
        <div style="font-size:11px;color:#666;">Ratings</div>
      </div>
      <div style="background:#1a1a1a;padding:12px 16px;border-radius:8px;text-align:center;flex:1;">
        <div style="font-size:24px;font-weight:700;color:#3ea6ff;">${stats.uniqueChannels}</div>
        <div style="font-size:11px;color:#666;">Channels</div>
      </div>
      <div style="background:#1a1a1a;padding:12px 16px;border-radius:8px;text-align:center;flex:1;">
        <div style="font-size:24px;font-weight:700;color:#3ea6ff;">${stats.uniqueCategories}</div>
        <div style="font-size:11px;color:#666;">Categories</div>
      </div>
    </div>

    <h3 style="color:#aaa;font-size:14px;margin:20px 0 8px;">Recent Ratings</h3>
    <table style="width:100%;border-collapse:collapse;">
      <tbody>${rows || '<tr><td style="padding:12px;color:#555;text-align:center;" colspan="4">No ratings yet</td></tr>'}</tbody>
    </table>
    <p style="margin-top:16px;"><a href="/manage" class="btn btn-primary btn-sm">Back to Preferences</a></p>
  `);
}

async function handleServeDigest(): Promise<Response> {
  const { readdir } = await import("node:fs/promises");
  try {
    const files = await readdir("reports");
    const htmlFiles = files.filter((f) => f.endsWith(".html")).sort().reverse();
    if (htmlFiles.length === 0) {
      return new Response("No digest reports found. Run the pipeline first.", { status: 404 });
    }
    const latest = `reports/${htmlFiles[0]}`;
    const file = Bun.file(latest);
    let html = await file.text();

    // Inject rating badges and highlight rated video cards
    const ratings = getAllRatings();
    const ratingEmojis: Record<number, string> = { 4: "🔥", 3: "👍", 2: "😐", 1: "👎" };
    const ratingBg: Record<number, string> = {
      4: "rgba(34,211,238,0.08)",
      3: "rgba(52,211,153,0.06)",
      2: "rgba(255,255,255,0.03)",
      1: "rgba(255,255,255,0.02)",
    };
    const ratingBorder: Record<number, string> = {
      4: "rgba(34,211,238,0.25)",
      3: "rgba(52,211,153,0.2)",
      2: "rgba(255,255,255,0.08)",
      1: "rgba(255,255,255,0.06)",
    };

    for (const [videoId, rating] of ratings) {
      const emoji = ratingEmojis[rating] ?? "?";
      const bg = ratingBg[rating] ?? "transparent";
      const border = ratingBorder[rating] ?? "transparent";

      // Highlight the entire video card with a tinted border
      html = html.replace(
        `id="v-${videoId}" class="video-card"`,
        `id="v-${videoId}" class="video-card" style="border-color:${border};background:${bg};"`,
      );

      // Add badge next to the video title
      const badge = `<span class="rated-badge" style="background:${border};color:#fff;">${emoji}</span>`;
      html = html.replace(
        new RegExp(`(id="v-${videoId}"[\\s\\S]*?class="video-title"[^>]*>[^<]+)(</a>)`),
        `$1${badge}$2`,
      );
    }

    return new Response(html, { headers: { "Content-Type": "text/html" } });
  } catch {
    return new Response("Failed to read digest", { status: 500 });
  }
}

export async function startApiServer(): Promise<void> {
  await ensureDb();

  Bun.serve({
    port: PORT,
    async fetch(req): Promise<Response> {
      const url = new URL(req.url);

      switch (url.pathname) {
        case "/rate": return handleRate(url);
        case "/stats": return handleRatingStats();
        case "/unsubscribe": return handleUnsubscribe(url);
        case "/recategorize": return handleRecategorize(url);
        case "/block": return handleBlock(url);
        case "/manage": return handleManage(url);
        case "/unblock": return handleUnblock(url);
        case "/health": return new Response("ok");
        case "/digest": return handleServeDigest();
        default: return new Response("Not found", { status: 404 });
      }
    },
  });

  logger.info(`API server running on http://localhost:${PORT}`);
}
