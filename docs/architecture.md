# Architecture

## Overview

`yt-sub-digest` fetches videos from all YouTube subscriptions posted the previous day, categorizes them using Claude Sonnet into a hierarchical taxonomy, ranks them by learned user interest, and delivers a styled digest via email and Telegram at 5:00 AM CST daily.

## System Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                     Cron (5 AM CST)                         │
│                     src/index.mts                           │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│              Pipeline (src/jobs/run-digest.mts)             │
│                                                             │
│  1. OAuth2 Auth ──► 2. Fetch Subscriptions (277 channels)   │
│                         │                                   │
│                         ▼                                   │
│  3. Fetch Yesterday's Uploads (batched, 10 channels/batch)  │
│         │                                                   │
│         ├── Filter blocked videos/channels                  │
│         ├── Apply shorts overrides                          │
│         │                                                   │
│         ▼                                                   │
│  4. Classify with Claude Sonnet (batches of 40)             │
│         │                                                   │
│         ├── Parent > Sub-category hierarchy                 │
│         ├── Channel hints from user feedback                │
│         ├── Sort by predicted interest (SQLite scores)      │
│         │                                                   │
│         ▼                                                   │
│  5. Render HTML Digest (glassmorphism UI)                   │
│         │                                                   │
│         ▼                                                   │
│  6. Send Email (Resend) + Telegram (Bot API)                │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│              API Server (port 3457)                          │
│              src/api/server.mts                              │
│                                                             │
│  GET  /digest        Serve latest digest with live badges   │
│  GET  /rate          Rate a video (1-4 scale)               │
│  GET  /recategorize  Change video category / mark as short  │
│  GET  /block         Block video or channel                 │
│  GET  /unsubscribe   YouTube unsubscribe (OAuth write)      │
│  GET  /manage        View/edit blocked items & overrides    │
│  GET  /stats         Interest profile & rating history      │
│  GET  /unblock       Remove a block                         │
│  GET  /health        Health check                           │
└─────────────────────────────────────────────────────────────┘
```

## Directory Structure

```
yt-sub-digest/
├── src/
│   ├── index.mts                 # Entry: cron scheduler + API server
│   ├── env.mts                   # Zod-validated environment variables
│   ├── config/
│   │   └── logger.mts            # Winston logger
│   ├── auth/
│   │   ├── authorize.mts         # One-time OAuth 2.0 browser flow
│   │   └── oauth.mts             # OAuth2 client factory (refresh token)
│   ├── youtube/
│   │   ├── subscriptions.mts     # Fetch all subscriptions (paginated)
│   │   └── videos.mts            # Fetch yesterday's uploads per channel
│   ├── categorize/
│   │   └── classify.mts          # Claude Sonnet batch classification
│   ├── digest/
│   │   └── render.mts            # Glassmorphism HTML email template
│   ├── notify/
│   │   ├── email.mts             # Resend email sender
│   │   └── telegram.mts          # Telegram Bot API (auto-chunked)
│   ├── api/
│   │   ├── server.mts            # Bun HTTP server (rate, block, recat, unsub)
│   │   └── unsubscribe.mts       # YouTube subscription delete
│   ├── data/
│   │   ├── db.mts                # SQLite (ratings, interest scores)
│   │   └── preferences.mts       # JSON (blocked, overrides, shorts)
│   └── interfaces/
│       └── i-video.mts           # Video, CategorizedVideo, DigestResult types
├── data/
│   ├── digest.db                 # SQLite database (ratings)
│   ├── blocked.json              # Blocked videos/channels
│   ├── category-overrides.json   # Manual category corrections
│   └── shorts-overrides.json     # Videos manually marked as Shorts
├── reports/
│   └── digest-YYYY-MM-DD.html    # Generated HTML digests
├── docs/                         # Documentation
├── .env                          # Environment variables (not committed)
├── .env.example                  # Template
├── client_secret.json            # Google OAuth credentials (not committed)
├── package.json
└── tsconfig.json
```

## Data Flow

### Classification Hierarchy

```
Technology (💻)
├── AI & LLMs
├── Development
├── Design Patterns
├── Cloud & Infrastructure
├── Developer Tools
├── Cybersecurity
├── Tech News
├── Database
├── Raspberry Pi & Hardware
└── Data & Analytics

Sports (🏈)
├── Football, Basketball, Baseball, Soccer
├── MMA/Boxing, Golf, Tennis, Olympics
└── Sports News, Fantasy Sports

Creative (🎨) │ Gaming (🎮) │ Lifestyle (🏠)
Finance (💰)  │ Education (📚) │ Entertainment (🎬)
```

### Interest Scoring

Ratings are stored in SQLite. Predicted interest is:

```
combinedScore = (channelScore × channelWeight)
              + (subCategoryScore × subWeight)
              + (parentCategoryScore × parentWeight)
```

- Channel weight: 50% (increases with more ratings, up to 60%)
- Sub-category weight: 30%
- Parent category weight: remaining %
- Default score: 2.5 (no data)

### Feedback Loop

1. User rates video → SQLite `ratings` table
2. Channel + category scores recomputed
3. Next digest sorts videos by predicted interest
4. User recategorizes → `category-overrides.json`
5. After 2+ corrections for same channel → channel hint injected into Sonnet prompt
6. User marks as Short → `shorts-overrides.json`
7. After 3+ shorts from same channel → all videos auto-detect as Shorts
