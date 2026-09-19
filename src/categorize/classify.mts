import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { env } from "../env.mjs";
import type { Video, CategorizedVideo, CategoryGroup, SubCategoryGroup, DigestResult } from "../interfaces/i-video.mjs";
import { logger } from "../config/logger.mjs";
import { getChannelCategoryHints } from "../data/preferences.mjs";
import { predictInterest, ensureDb } from "../data/db.mjs";

const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

const videoClassificationSchema = z.object({
  videos: z.array(
    z.object({
      videoId: z.string(),
      parentCategory: z.string().default("Other"),
      subCategory: z.string().default("General"),
      categoryEmoji: z.string().default("📺"),
      summary: z.string().default(""),
      // Handle case where Sonnet returns flat "category" instead of parent/sub
      category: z.string().optional(),
    }),
  ),
});

type ClassifiedItem = z.infer<typeof videoClassificationSchema>["videos"][number];

const BATCH_SIZE = 25;

const CLASSIFICATION_PROMPT = `Categorize these YouTube videos using a PARENT > SUB-CATEGORY hierarchy.

For each video return:
- parentCategory: The top-level group
- subCategory: A specific focus within that group
- categoryEmoji: single emoji for the PARENT category
- summary: 1-sentence summary under 100 chars

## Category Hierarchy:

### Technology (💻)
Sub-categories:
- AI & LLMs — AI, machine learning, LLMs, Claude, ChatGPT, Gemini, prompt engineering, RAG, agents
- Development — Programming, coding tutorials, frameworks, libraries, web dev, mobile dev
- Design Patterns — Software architecture, design patterns, system design, clean code, SOLID, DDD
- Cloud & Infrastructure — AWS, Azure, GCP, Docker, Kubernetes, serverless, networking
- Developer Tools — IDEs, CLI tools, Git, VS Code, terminal, productivity tools
- Cybersecurity — Security, hacking, CTFs, penetration testing, privacy
- Tech News — Industry news, product launches, reviews, tech commentary
- Database — SQL, NoSQL, PostgreSQL, MongoDB, Redis, database design, migrations, ORMs
- Raspberry Pi & Hardware — Raspberry Pi, Arduino, embedded systems, SBCs, home lab, self-hosting
- Data & Analytics — Data engineering, BI, data science, analytics, ETL, visualization

### Woodworking (🪵)
Sub-categories:
- CNC — CNC routers, laser cutters, CNC projects, CAD/CAM, V-carving, Shapeoko, X-Carve
- Hand Tools — Hand planes, chisels, hand saws, joinery by hand
- Power Tools — Table saw, router, bandsaw, planer, jointer, drill press
- Furniture — Tables, chairs, desks, shelves, cabinets, credenzas
- Shop — Workshop setup, dust collection, jigs, organization, shop tours
- Turning — Lathe, bowls, pens, spindle turning
- General — Tips, techniques, wood selection, finishing, beginner guides

### Creative (🎨)
Sub-categories: DIY, Art, Photography, Music, Gardening

### Gaming (🎮)
Sub-categories: Reviews, Walkthroughs, Esports, Game Dev, Commentary

### Lifestyle (🏠)
Sub-categories: Cooking, Fitness, Health, Fashion, Travel, Vlog, Pets

### Finance (💰)
Sub-categories: Investing, Real Estate, Crypto, Personal Finance, Markets

### Education (📚)
Sub-categories: Science, History, Language, Math, Career

### Sports (🏈)
Sub-categories: Football, Basketball, Baseball, Soccer, MMA/Boxing, Golf, Tennis, Olympics, Sports News, Fantasy Sports

### Entertainment (🎬)
Sub-categories: Comedy, Podcast, News, Commentary, Film, TV, Reaction

Use consistent names. If a video doesn't fit a listed sub-category, create a sensible one under the right parent.`;

function extractJson(text: string): string {
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    return fenceMatch[1]!.trim();
  }

  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1);
  }

  return text.trim();
}

async function classifyBatch(batch: Video[], channelHints: Map<string, string>): Promise<ClassifiedItem[]> {
  const videoList = batch.map((v) => ({
    videoId: v.videoId,
    title: v.title,
    description: v.description.slice(0, 200),
    channelTitle: v.channelTitle,
  }));

  const relevantHints = batch
    .filter((v) => channelHints.has(v.channelTitle))
    .map((v) => `- "${v.channelTitle}" is usually "${channelHints.get(v.channelTitle)}"`)
    .filter((hint, i, arr) => arr.indexOf(hint) === i);

  const hintsSection = relevantHints.length > 0
    ? `\n\n## Channel Hints (from user feedback):\n${relevantHints.join("\n")}`
    : "";

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 8192,
    messages: [
      {
        role: "user",
        content: `${CLASSIFICATION_PROMPT}${hintsSection}

Videos:
${JSON.stringify(videoList)}

Respond with ONLY a JSON object, no markdown, no explanation:
{"videos":[{"videoId":"...","parentCategory":"Technology","subCategory":"AI & LLMs","categoryEmoji":"💻","summary":"..."}]}`,
      },
    ],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("No text response from Claude");
  }

  const jsonStr = extractJson(textBlock.text);
  let parsed: z.infer<typeof videoClassificationSchema>;
  try {
    parsed = videoClassificationSchema.parse(JSON.parse(jsonStr));
  } catch {
    // Attempt to fix truncated JSON by closing open arrays/objects
    const fixed = jsonStr.replace(/,?\s*$/, "") + "]}";
    parsed = videoClassificationSchema.parse(JSON.parse(fixed));
    logger.warn(`Repaired truncated JSON in batch response`);
  }
  return parsed.videos;
}

function sortByInterest(videos: CategorizedVideo[]): CategorizedVideo[] {
  return [...videos].sort((a, b) => {
    const scoreA = predictInterest(a.channelId, a.parentCategory, a.subCategory).combinedScore;
    const scoreB = predictInterest(b.channelId, b.parentCategory, b.subCategory).combinedScore;
    return scoreB - scoreA;
  });
}

function groupByHierarchy(videos: CategorizedVideo[]): CategoryGroup[] {
  const parentMap = new Map<string, {
    emoji: string;
    subMap: Map<string, CategorizedVideo[]>;
    allVideos: CategorizedVideo[];
  }>();

  for (const video of videos) {
    const parent = parentMap.get(video.parentCategory) ?? {
      emoji: video.categoryEmoji,
      subMap: new Map<string, CategorizedVideo[]>(),
      allVideos: [],
    };

    parent.allVideos.push(video);

    const subVideos = parent.subMap.get(video.subCategory) ?? [];
    subVideos.push(video);
    parent.subMap.set(video.subCategory, subVideos);

    parentMap.set(video.parentCategory, parent);
  }

  const groups: CategoryGroup[] = [];
  for (const [name, data] of parentMap) {
    const subCategories: SubCategoryGroup[] = Array.from(data.subMap.entries())
      .map(([subName, subVideos]) => ({ name: subName, videos: sortByInterest(subVideos) }))
      .sort((a, b) => b.videos.length - a.videos.length);

    groups.push({
      name,
      emoji: data.emoji,
      subCategories,
      videos: data.allVideos,
    });
  }

  // Technology always first, AI & LLMs sub-category first within it
  const PRIORITY_ORDER = ["Technology", "Woodworking"];

  return groups.sort((a, b) => {
    const aPriority = PRIORITY_ORDER.indexOf(a.name);
    const bPriority = PRIORITY_ORDER.indexOf(b.name);
    const aRank = aPriority >= 0 ? aPriority : PRIORITY_ORDER.length;
    const bRank = bPriority >= 0 ? bPriority : PRIORITY_ORDER.length;
    if (aRank !== bRank) return aRank - bRank;
    return b.videos.length - a.videos.length;
  }).map((group) => {
    if (group.name === "Technology") {
      const AI_FIRST = ["AI & LLMs"];
      group.subCategories.sort((a, b) => {
        const aIdx = AI_FIRST.indexOf(a.name);
        const bIdx = AI_FIRST.indexOf(b.name);
        const aR = aIdx >= 0 ? aIdx : AI_FIRST.length;
        const bR = bIdx >= 0 ? bIdx : AI_FIRST.length;
        if (aR !== bR) return aR - bR;
        return b.videos.length - a.videos.length;
      });
    }
    return group;
  });
}

/**
 * Classifies videos in batches using Claude Sonnet.
 * Returns hierarchical parent > sub-category grouping.
 */
export async function classifyVideos(videos: Video[]): Promise<DigestResult> {
  if (videos.length === 0) {
    return { date: "", totalVideos: 0, totalShorts: 0, totalChannels: 0, categories: [], shortCategories: [] };
  }

  await ensureDb();

  const totalBatches = Math.ceil(videos.length / BATCH_SIZE);
  logger.info(`Classifying ${videos.length} videos with Claude Sonnet (${totalBatches} batches)`);

  const channelHints = await getChannelCategoryHints();
  if (channelHints.size > 0) {
    logger.info(`Using ${channelHints.size} learned channel category hints`);
  }

  const allClassified: ClassifiedItem[] = [];

  for (let i = 0; i < videos.length; i += BATCH_SIZE) {
    const batch = videos.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;

    logger.info(`Processing batch ${batchNum}/${totalBatches} (${batch.length} videos)`);

    const results = await classifyBatch(batch, channelHints);
    allClassified.push(...results);
  }

  // Merge classification with video data
  const classificationMap = new Map(allClassified.map((v) => [v.videoId, v]));

  const categorizedVideos: CategorizedVideo[] = videos.map((video) => {
    const classification = classificationMap.get(video.videoId);
    return {
      ...video,
      parentCategory: classification?.parentCategory ?? "Other",
      subCategory: classification?.subCategory ?? "General",
      category: classification
        ? `${classification.parentCategory} > ${classification.subCategory}`
        : "Other > General",
      categoryEmoji: classification?.categoryEmoji ?? "📺",
      summary: classification?.summary ?? "",
    };
  });

  const longForm = categorizedVideos.filter((v) => !v.isShort);
  const shorts = categorizedVideos.filter((v) => v.isShort);

  const uniqueChannels = new Set(videos.map((v) => v.channelId));

  const now = new Date();
  const cstNow = new Date(now.toLocaleString("en-US", { timeZone: "America/Chicago" }));
  const dayOfWeek = cstNow.getDay();

  const fmtOpts: Intl.DateTimeFormatOptions = { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "America/Chicago" };
  let dateLabel: string;

  if (dayOfWeek === 1) {
    const saturday = new Date(cstNow);
    saturday.setDate(saturday.getDate() - 2);
    const sunday = new Date(cstNow);
    sunday.setDate(sunday.getDate() - 1);
    const satLabel = saturday.toLocaleDateString("en-US", { month: "long", day: "numeric" });
    const sunLabel = sunday.toLocaleDateString("en-US", fmtOpts);
    dateLabel = `Weekend: ${satLabel} \u2014 ${sunLabel}`;
  } else {
    cstNow.setDate(cstNow.getDate() - 1);
    dateLabel = cstNow.toLocaleDateString("en-US", fmtOpts);
  }

  return {
    date: dateLabel,
    totalVideos: longForm.length,
    totalShorts: shorts.length,
    totalChannels: uniqueChannels.size,
    categories: groupByHierarchy(longForm),
    shortCategories: groupByHierarchy(shorts),
  };
}
