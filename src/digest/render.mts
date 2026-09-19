import type { DigestResult, CategorizedVideo, CategoryGroup, SubCategoryGroup } from "../interfaces/i-video.mjs";

const API_BASE = "http://localhost:3457";
let currentDigestDate = "";

function esc(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function timeAgo(publishedAt: string): string {
  const diff = Date.now() - new Date(publishedAt).getTime();
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 1) return "Just now";
  if (hours === 1) return "1 hour ago";
  return `${hours}h ago`;
}

function rateUrl(video: CategorizedVideo, rating: number): string {
  const p = new URLSearchParams({
    videoId: video.videoId,
    title: video.title,
    channelId: video.channelId,
    channelTitle: video.channelTitle,
    parentCategory: video.parentCategory,
    subCategory: video.subCategory,
    rating: String(rating),
  });
  return `${API_BASE}/rate?${p.toString()}`;
}

function actionUrl(path: string, params: Record<string, string>): string {
  return `${API_BASE}/${path}?${new URLSearchParams(params).toString()}`;
}

function renderVideoCard(video: CategorizedVideo): string {
  const unsub = actionUrl("unsubscribe", { channelId: video.channelId, channelName: video.channelTitle });
  const recat = actionUrl("recategorize", { videoId: video.videoId, videoTitle: video.title, channelTitle: video.channelTitle, currentCategory: video.category });
  const block = actionUrl("block", { videoId: video.videoId, channelId: video.channelId, title: video.title, channelTitle: video.channelTitle });
  const markShort = actionUrl("recategorize", { videoId: video.videoId, videoTitle: video.title, channelTitle: video.channelTitle, currentCategory: video.category, newCategory: "SHORT" });
  const queueAdd = actionUrl("queue/add", { videoId: video.videoId, title: video.title, channelTitle: video.channelTitle, thumbnailUrl: video.thumbnailUrl, duration: video.duration, digestDate: currentDigestDate });

  return `
    <div id="v-${esc(video.videoId)}" class="video-card">
      <a href="${esc(video.url)}" class="thumb" target="_blank">
        <img src="${esc(video.thumbnailUrl)}" alt="" loading="lazy" />
        <span class="duration">${esc(video.duration)}</span>
      </a>
      <div class="video-body">
        <a href="${esc(video.url)}" class="video-title" target="_blank">${esc(video.title)}</a>
        <div class="video-channel">${esc(video.channelTitle)} <span class="video-meta">&bull; ${timeAgo(video.publishedAt)}</span></div>
        <div class="video-summary">${esc(video.summary)}</div>
        <div class="video-actions">
          <div class="rate-group">
            <a href="${esc(queueAdd)}" class="rate-btn rate-queue" title="Add to Watch Queue">➕</a>
            <a href="${esc(rateUrl(video, 4))}" class="rate-btn rate-fire" title="Must Watch">🔥</a>
            <a href="${esc(rateUrl(video, 3))}" class="rate-btn rate-good" title="Good">👍</a>
            <a href="${esc(rateUrl(video, 2))}" class="rate-btn rate-meh" title="Meh">😐</a>
            <a href="${esc(rateUrl(video, 1))}" class="rate-btn rate-skip" title="Skip">👎</a>
          </div>
          <div class="action-group">
            <a href="${esc(markShort)}" class="action-link action-short" target="_blank">⚡</a>
            <a href="${esc(unsub)}" class="action-link" target="_blank">unsub</a>
            <a href="${esc(recat)}" class="action-link" target="_blank">recat</a>
            <a href="${esc(block)}" class="action-link" target="_blank">block</a>
          </div>
        </div>
      </div>
    </div>`;
}

function renderShortCard(video: CategorizedVideo): string {
  return `
    <a href="${esc(video.url)}" class="short-card" target="_blank">
      <div class="short-thumb">
        <img src="${esc(video.thumbnailUrl)}" alt="" loading="lazy" />
        <span class="duration">${esc(video.duration)}</span>
      </div>
      <div class="short-title">${esc(video.title)}</div>
      <div class="short-channel">${esc(video.channelTitle)}</div>
    </a>`;
}

function renderSubCategory(sub: SubCategoryGroup): string {
  return `
    <div class="sub-category">
      <div class="sub-header">
        <span class="sub-name">${esc(sub.name)}</span>
        <span class="sub-count">${sub.videos.length}</span>
      </div>
      <div class="video-grid">
        ${sub.videos.map(renderVideoCard).join("")}
      </div>
    </div>`;
}

function renderCategory(cat: CategoryGroup): string {
  const total = cat.videos.length;
  const hasSubs = cat.subCategories.length > 1;

  if (hasSubs) {
    const subs = cat.subCategories.map(renderSubCategory).join("");
    return `
      <div class="category-card glass-panel">
        <div class="cat-header">
          <div class="cat-title-group">
            <span class="cat-emoji">${cat.emoji}</span>
            <span class="cat-name">${esc(cat.name)}</span>
          </div>
          <span class="cat-count">${total}</span>
        </div>
        ${subs}
      </div>`;
  }

  return `
    <div class="category-card glass-panel">
      <div class="cat-header">
        <div class="cat-title-group">
          <span class="cat-emoji">${cat.emoji}</span>
          <span class="cat-name">${esc(cat.name)}</span>
        </div>
        <span class="cat-count">${total}</span>
      </div>
      <div class="video-grid">
        ${cat.videos.map(renderVideoCard).join("")}
      </div>
    </div>`;
}

function renderShortCategory(cat: CategoryGroup): string {
  if (cat.subCategories.length > 1) {
    const subs = cat.subCategories.map((sub) => `
      <div class="short-sub">
        <div class="short-sub-label">${esc(sub.name)} (${sub.videos.length})</div>
        <div class="short-grid">${sub.videos.map(renderShortCard).join("")}</div>
      </div>`).join("");

    return `
      <div class="short-cat-section">
        <div class="short-cat-header">
          <span>${cat.emoji}</span>
          <span class="short-cat-name">${esc(cat.name)}</span>
          <span class="short-cat-count">(${cat.videos.length})</span>
        </div>
        ${subs}
      </div>`;
  }

  return `
    <div class="short-cat-section">
      <div class="short-cat-header">
        <span>${cat.emoji}</span>
        <span class="short-cat-name">${esc(cat.name)}</span>
        <span class="short-cat-count">(${cat.videos.length})</span>
      </div>
      <div class="short-grid">${cat.videos.map(renderShortCard).join("")}</div>
    </div>`;
}

export function renderDigestEmail(digest: DigestResult): string {
  // Extract a YYYY-MM-DD date for playlist naming
  const dateMatch = digest.date.match(/(\w+ \d+, \d{4})/);
  if (dateMatch) {
    const parsed = new Date(dateMatch[1]!);
    if (!isNaN(parsed.getTime())) {
      currentDigestDate = parsed.toISOString().split("T")[0]!;
    }
  }

  const categories = digest.categories.map(renderCategory).join("");

  const shortsSection = digest.shortCategories.length > 0
    ? `
    <div class="shorts-section glass-panel">
      <div class="cat-header">
        <div class="cat-title-group">
          <span class="cat-emoji">⚡</span>
          <span class="cat-name">Shorts</span>
        </div>
        <span class="cat-count">${digest.totalShorts} shorts</span>
      </div>
      ${digest.shortCategories.map(renderShortCategory).join("")}
    </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>YouTube Daily Digest — ${esc(digest.date)}</title>
  <style>
    /* ── Reset & Base ── */
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #06090f;
      color: #e8eaed;
      min-height: 100vh;
    }

    /* ── Vibrant gradient background ── */
    body::before {
      content: '';
      position: fixed;
      inset: 0;
      background:
        radial-gradient(ellipse 700px 500px at 15% 5%, rgba(0, 200, 255, 0.12), transparent),
        radial-gradient(ellipse 600px 400px at 85% 20%, rgba(0, 255, 135, 0.08), transparent),
        radial-gradient(ellipse 500px 350px at 50% 70%, rgba(56, 189, 248, 0.06), transparent),
        radial-gradient(ellipse 400px 300px at 30% 90%, rgba(52, 211, 153, 0.05), transparent);
      z-index: -1;
    }

    /* ── Container ── */
    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 32px 20px;
    }

    /* ── Category cascade ── */
    .categories-grid {
      columns: 2;
      column-gap: 20px;
    }

    /* ── Glassmorphism panels ── */
    .glass-panel {
      background: rgba(255, 255, 255, 0.035);
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      border: 1px solid rgba(255, 255, 255, 0.07);
      border-radius: 20px;
      padding: 20px;
      margin-bottom: 20px;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
      break-inside: avoid;
    }

    /* ── Header ── */
    .header {
      text-align: center;
      padding: 40px 0 32px;
    }
    .header h1 {
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.5px;
      background: linear-gradient(135deg, #fff 0%, #67e8f9 50%, #22d3ee 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }
    .header .date { font-size: 14px; color: rgba(255,255,255,0.4); margin-top: 8px; }
    .header .stats {
      display: inline-flex;
      gap: 16px;
      margin-top: 16px;
      background: rgba(255,255,255,0.05);
      backdrop-filter: blur(16px);
      border: 1px solid rgba(34, 211, 238, 0.12);
      border-radius: 14px;
      padding: 12px 24px;
      box-shadow: 0 4px 24px rgba(0, 0, 0, 0.2);
    }
    .stat { text-align: center; }
    .stat-value { font-size: 20px; font-weight: 700; color: #22d3ee; }
    .stat-label { font-size: 10px; color: rgba(255,255,255,0.35); text-transform: uppercase; letter-spacing: 0.5px; }
    .stat-divider { width: 1px; background: rgba(255,255,255,0.1); }

    /* ── Category header ── */
    .cat-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
      padding-bottom: 14px;
      border-bottom: 1px solid rgba(255,255,255,0.06);
    }
    .cat-title-group { display: flex; align-items: center; gap: 10px; }
    .cat-emoji { font-size: 24px; }
    .cat-name {
      font-size: 18px;
      font-weight: 700;
      color: #fff;
      letter-spacing: -0.3px;
    }
    .cat-count {
      font-size: 12px;
      color: rgba(255,255,255,0.35);
      background: rgba(255,255,255,0.06);
      padding: 4px 12px;
      border-radius: 20px;
    }

    /* ── Sub-category ── */
    .sub-category { margin-bottom: 16px; }
    .sub-header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
      padding-left: 4px;
    }
    .sub-name { font-size: 14px; font-weight: 600; color: rgba(255,255,255,0.7); }
    .sub-count {
      font-size: 10px;
      color: rgba(255,255,255,0.3);
      background: rgba(255,255,255,0.05);
      padding: 2px 8px;
      border-radius: 10px;
    }

    /* ── Video grid ── */
    .video-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }

    /* ── Video card (vertical tile) ── */
    .video-card {
      display: flex;
      flex-direction: column;
      width: calc(50% - 6px);
      padding: 10px;
      border-radius: 12px;
      background: rgba(255,255,255,0.02);
      border: 1px solid transparent;
      transition: all 0.2s ease;
    }
    .video-card:hover {
      background: rgba(255,255,255,0.06);
      border-color: rgba(34, 211, 238, 0.15);
      box-shadow: 0 4px 20px rgba(34, 211, 238, 0.05);
    }

    /* Thumbnail */
    .thumb {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: 10px;
      overflow: hidden;
      background: rgba(255,255,255,0.05);
      display: block;
    }
    .thumb img { width: 100%; height: 100%; object-fit: cover; }
    .duration {
      position: absolute;
      bottom: 6px;
      right: 6px;
      background: rgba(0,0,0,0.75);
      backdrop-filter: blur(4px);
      color: #fff;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 4px;
      letter-spacing: 0.3px;
    }

    /* Video body */
    .video-body { flex: 1; min-width: 0; display: flex; flex-direction: column; padding-top: 8px; }
    .video-title {
      font-size: 13px;
      font-weight: 600;
      color: #f0f0f3;
      line-height: 1.35;
      text-decoration: none;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .video-title:hover { color: #67e8f9; }
    .video-channel { font-size: 11px; color: rgba(255,255,255,0.45); margin-top: 4px; }
    .video-meta { color: rgba(255,255,255,0.25); }
    .video-summary {
      font-size: 11px;
      color: rgba(255,255,255,0.35);
      line-height: 1.35;
      margin-top: 4px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    /* ── Actions row ── */
    .video-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: auto;
      padding-top: 6px;
      flex-wrap: wrap;
    }

    /* Rating buttons */
    .rate-group { display: flex; gap: 4px; }
    .rate-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 26px;
      font-size: 14px;
      text-decoration: none;
      border-radius: 10px;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.08);
      transition: all 0.2s ease;
      cursor: pointer;
    }
    .rate-btn:hover { transform: scale(1.2); box-shadow: 0 4px 16px rgba(0,0,0,0.3); }
    .rate-fire:hover { background: rgba(239, 68, 68, 0.25); border-color: rgba(239, 68, 68, 0.5); box-shadow: 0 4px 16px rgba(239, 68, 68, 0.15); }
    .rate-good:hover { background: rgba(34, 197, 94, 0.25); border-color: rgba(34, 197, 94, 0.5); box-shadow: 0 4px 16px rgba(34, 197, 94, 0.15); }
    .rate-meh:hover { background: rgba(234, 179, 8, 0.2); border-color: rgba(234, 179, 8, 0.4); box-shadow: 0 4px 16px rgba(234, 179, 8, 0.1); }
    .rate-skip:hover { background: rgba(148, 163, 184, 0.2); border-color: rgba(148, 163, 184, 0.35); box-shadow: 0 4px 16px rgba(148, 163, 184, 0.1); }

    /* Action links */
    .action-group { display: flex; gap: 6px; margin-left: auto; }
    .action-link {
      font-size: 11px;
      color: rgba(255,255,255,0.25);
      text-decoration: none;
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.06);
      transition: all 0.15s ease;
    }
    .action-link:hover {
      color: rgba(255,255,255,0.6);
      background: rgba(255,255,255,0.05);
      border-color: rgba(255,255,255,0.12);
    }
    .action-short { color: rgba(250, 204, 21, 0.5); border-color: rgba(250, 204, 21, 0.15); }
    .action-short:hover { color: rgba(250, 204, 21, 0.9); background: rgba(250, 204, 21, 0.1); border-color: rgba(250, 204, 21, 0.3); }
    .rate-queue:hover { background: rgba(34, 211, 238, 0.2); border-color: rgba(34, 211, 238, 0.4); box-shadow: 0 4px 16px rgba(34, 211, 238, 0.15); }
    .rate-queue.queued { background: rgba(34, 211, 238, 0.2); border-color: rgba(34, 211, 238, 0.4); }

    /* ── Shorts ── */
    .short-grid { display: flex; flex-wrap: wrap; gap: 10px; }
    .short-card {
      width: 120px;
      text-decoration: none;
      color: inherit;
      transition: transform 0.15s ease;
    }
    .short-card:hover { transform: translateY(-2px); }
    .short-thumb {
      width: 120px;
      height: 213px;
      border-radius: 10px;
      overflow: hidden;
      position: relative;
      background: rgba(255,255,255,0.05);
    }
    .short-thumb img { width: 100%; height: 100%; object-fit: cover; }
    .short-title {
      font-size: 11px;
      color: rgba(255,255,255,0.7);
      margin-top: 6px;
      line-height: 1.25;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .short-channel { font-size: 10px; color: rgba(255,255,255,0.3); margin-top: 3px; }
    .short-cat-section { margin-bottom: 16px; }
    .short-cat-header { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
    .short-cat-name { font-size: 13px; font-weight: 600; color: rgba(255,255,255,0.65); }
    .short-cat-count { font-size: 11px; color: rgba(255,255,255,0.3); }
    .short-sub { margin-bottom: 14px; }
    .short-sub-label { font-size: 12px; color: rgba(255,255,255,0.35); margin-bottom: 8px; }

    /* ── Footer ── */
    .footer {
      text-align: center;
      padding: 24px 0 8px;
      margin-top: 8px;
    }
    .footer p { font-size: 12px; color: rgba(255,255,255,0.2); }
    .footer a { color: #22d3ee; text-decoration: none; }
    .footer a:hover { color: #67e8f9; text-decoration: underline; }

    /* ── Rated badge (injected by server) ── */
    .rated-badge {
      display: inline-block;
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 6px;
      margin-left: 6px;
      font-weight: 600;
      vertical-align: middle;
    }

    /* ── Responsive ── */
    @media (max-width: 900px) {
      .categories-grid { columns: 1; }
      .video-card { width: calc(50% - 6px); }
    }
    @media (max-width: 600px) {
      .video-card { width: 100%; }
      .header .stats { flex-direction: column; gap: 8px; padding: 12px 16px; }
      .stat-divider { width: 100%; height: 1px; }
    }
  </style>
</head>
<body>
  <div class="container">

    <div class="header">
      <h1>Daily Digest</h1>
      <div class="date">${esc(digest.date)}</div>
      <div class="stats">
        <div class="stat">
          <div class="stat-value">${digest.totalVideos}</div>
          <div class="stat-label">Videos</div>
        </div>
        <div class="stat-divider"></div>
        <div class="stat">
          <div class="stat-value">${digest.totalShorts}</div>
          <div class="stat-label">Shorts</div>
        </div>
        <div class="stat-divider"></div>
        <div class="stat">
          <div class="stat-value">${digest.totalChannels}</div>
          <div class="stat-label">Channels</div>
        </div>
      </div>
    </div>

    <div class="categories-grid">
      ${categories}
    </div>
    ${shortsSection}

    <div class="footer">
      <p>Delivered at 5:00 AM CST &bull; YouTube Subscriptions + Claude Sonnet</p>
      <p style="margin-top:8px;">
        <a href="${API_BASE}/queue">Watch Queue</a>
        &nbsp;&bull;&nbsp;
        <a href="${API_BASE}/manage">Preferences</a>
        &nbsp;&bull;&nbsp;
        <a href="${API_BASE}/stats">Interest Profile</a>
      </p>
    </div>

  </div>
</body>
</html>`;
}
