import { env } from "../env.mjs";
import { logger } from "../config/logger.mjs";
import type { DigestResult, CategoryGroup } from "../interfaces/i-video.mjs";

const TELEGRAM_API = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}`;
const API_BASE = "http://localhost:3457";

function escapeMarkdown(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

function formatCategories(categories: CategoryGroup[], isShorts: boolean): string {
  const lines: string[] = [];

  for (const category of categories) {
    const totalCount = category.videos.length;
    lines.push(`${category.emoji} *${escapeMarkdown(category.name.toUpperCase())}* \\(${totalCount}\\)`);

    for (const sub of category.subCategories) {
      if (category.subCategories.length > 1) {
        lines.push(`  *${escapeMarkdown(sub.name)}* \\(${sub.videos.length}\\)`);
      }

      for (const video of sub.videos) {
        const title = escapeMarkdown(video.title);
        const channel = escapeMarkdown(video.channelTitle);
        const shortUrl = `https://youtu.be/${video.videoId}`;

        if (isShorts) {
          lines.push(`    [${title}](${shortUrl}) · ${channel}`);
        } else {
          lines.push(`  ▸ [${title}](${shortUrl})`);
          lines.push(`    ${channel} · ${escapeMarkdown(video.duration)}`);
        }
      }
    }

    lines.push("");
  }

  return lines.join("\n");
}

function formatTelegramMessage(digest: DigestResult): string {
  const lines: string[] = [];

  lines.push(`📺 *Your Daily Digest — ${escapeMarkdown(digest.date)}*`);
  lines.push(`${digest.totalVideos} videos \\+ ${digest.totalShorts} shorts from ${digest.totalChannels} channels`);
  lines.push("");

  lines.push(formatCategories(digest.categories, false));

  if (digest.shortCategories.length > 0) {
    lines.push(`⚡ *SHORTS* \\(${digest.totalShorts}\\)`);
    lines.push("");
    lines.push(formatCategories(digest.shortCategories, true));
  }

  lines.push(`[Manage Preferences](${API_BASE}/manage)`);

  return lines.join("\n");
}

async function sendTelegramMessage(chatId: string, text: string): Promise<void> {
  const maxLength = 4000; // Leave some margin below 4096
  const chunks: string[] = [];

  if (text.length <= maxLength) {
    chunks.push(text);
  } else {
    // Split on double newlines (category boundaries)
    const sections = text.split("\n\n");
    let current = "";

    for (const section of sections) {
      // If a single section is too long, split on single newlines
      if (section.length > maxLength) {
        if (current) { chunks.push(current.trim()); current = ""; }
        const lines = section.split("\n");
        for (const line of lines) {
          if (current.length + line.length + 1 > maxLength) {
            if (current) chunks.push(current.trim());
            current = line;
          } else {
            current += (current ? "\n" : "") + line;
          }
        }
        continue;
      }

      if (current.length + section.length + 2 > maxLength) {
        if (current) chunks.push(current.trim());
        current = section;
      } else {
        current += (current ? "\n\n" : "") + section;
      }
    }
    if (current) chunks.push(current.trim());
  }

  for (const chunk of chunks) {
    const res = await fetch(`${TELEGRAM_API}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: chunk,
        parse_mode: "MarkdownV2",
        disable_web_page_preview: true,
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Telegram API error (${res.status}): ${body}`);
    }
  }
}

export async function sendTelegramDigest(digest: DigestResult): Promise<void> {
  const message = formatTelegramMessage(digest);
  await sendTelegramMessage(env.TELEGRAM_CHAT_ID, message);
  logger.info("Telegram digest sent successfully");
}
