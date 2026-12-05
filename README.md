# PinEar

PinEar is a social platform for sharing music moments. Find a song on SoundCloud or YouTube Music, trim a 15-60 second clip, and share it with your followers. Think of it as Instagram Stories, but for music.

<p align="center">
  <img src="public/logo.png" alt="PinEar" width="280" />
</p>

## What You Can Do

**Share clips** -- Search millions of songs across SoundCloud and YouTube Music, trim the best part with an interactive waveform editor, and post it with a caption. Each clip can hold up to 5 tracks, so you can curate a mini-playlist for a mood, a memory, or a moment.

**Discover music** -- Scroll through a feed of clips from people you follow or explore what everyone's sharing. Every clip has a built-in waveform player — tap to listen without leaving the feed.

**Interact** -- Like, comment, and repost clips. Mention people with @username in comments and they'll get notified. Reposted clips show up in your profile with attribution.

**Build your circle** -- Follow people whose taste you vibe with. Mark your closest friends as Close Friends and share private clips that only they can see. You can even exclude specific people from seeing a particular clip.

**Stay in the loop** -- Get notified when someone likes your clip, comments, reposts, follows you, or mentions you. Unread counts show up on your navigation so you never miss anything.

## How It Works

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#8b5cf6', 'primaryTextColor': '#ffffff', 'primaryBorderColor': '#7c3aed', 'secondaryColor': '#1e1b4b', 'secondaryTextColor': '#c4b5fd', 'secondaryBorderColor': '#3730a3', 'lineColor': '#7c3aed', 'textColor': '#e9e5f5'}}}%%
flowchart LR
    A["Search a song<br/>SoundCloud or YouTube Music"] --> B["Trim the best part<br/>15s · 30s · 60s"]
    B --> C["Add a caption<br/>& set who can see it"]
    C --> D["Post your clip<br/>It shows up in the feed"]
    D --> E["People listen, like,<br/>comment & repost"]
```

You don't upload any audio files. PinEar streams directly from the original platform — you're just picking the best part and sharing it.

## The Feed

Your feed has two tabs:

- **Discover** -- Clips from everyone on the platform, newest first. This is how you find new people and new music.
- **Following** -- Clips only from people you follow, including close-friends-only posts you have access to.

Clips load as you scroll — infinite scroll, no page buttons. Each clip card shows the poster's avatar, caption, album art, waveform player, and interaction buttons all in one place.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#8b5cf6', 'primaryTextColor': '#ffffff', 'primaryBorderColor': '#7c3aed', 'secondaryColor': '#1e1b4b', 'secondaryTextColor': '#c4b5fd', 'secondaryBorderColor': '#3730a3', 'lineColor': '#7c3aed', 'textColor': '#e9e5f5'}}}%%
flowchart TB
    subgraph Feed["Your Feed"]
        direction TB
        D["Discover Tab<br/>Everyone's clips"]
        F["Following Tab<br/>People you follow"]
    end

    subgraph Card["Each Clip Card"]
        direction TB
        H["User avatar + name + follow button"]
        C["Caption text"]
        T["Track info — album art, title, artist"]
        W["Waveform player — tap to play"]
        A["Like · Comment · Repost buttons"]
    end

    Feed --> Card
    H --> C --> T --> W --> A
```

## Privacy Controls

Not everything has to be public. PinEar gives you layered control over who sees what.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#8b5cf6', 'primaryTextColor': '#ffffff', 'primaryBorderColor': '#7c3aed', 'secondaryColor': '#1e1b4b', 'secondaryTextColor': '#c4b5fd', 'secondaryBorderColor': '#3730a3', 'lineColor': '#7c3aed', 'textColor': '#e9e5f5'}}}%%
flowchart TB
    subgraph Account["Account Level"]
        PUB["Public profile<br/>Anyone can see your clips"]
        PRV["Private profile<br/>Followers only"]
    end

    subgraph Clip["Per-Clip Level"]
        ALL["Public clip<br/>Visible to everyone"]
        CF["Close Friends only<br/>Just your inner circle"]
        EX["User exclusions<br/>Hide from specific people"]
    end

    Account --> Clip
```

**Close Friends** work like Instagram's — you pick a subset of your followers who get access to your more personal shares. On top of that, you can exclude individual users from any clip, even a public one.

## Waveform Player

Every clip has a visual waveform built from the actual audio data. The bars represent the amplitude of the song at each moment so you can see the drops, the builds, and the quiet parts before you even press play.

During creation, the waveform is interactive — drag to select exactly which section to clip. During playback in the feed, it shows a progress bar moving through the bars so you can see where you are in the clip.

The audio streams directly from SoundCloud or YouTube Music through the PinEar server, so playback works everywhere without needing accounts on those platforms.

## Notifications

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#8b5cf6', 'primaryTextColor': '#ffffff', 'primaryBorderColor': '#7c3aed', 'secondaryColor': '#1e1b4b', 'secondaryTextColor': '#c4b5fd', 'secondaryBorderColor': '#3730a3', 'lineColor': '#7c3aed', 'textColor': '#e9e5f5'}}}%%
flowchart LR
    subgraph Actions["Someone..."]
        L["Likes your clip"]
        C["Comments on your clip"]
        R["Reposts your clip"]
        F["Follows you"]
        M["Mentions you in a comment"]
    end

    subgraph You["You see"]
        B["Unread badge<br/>on nav icon"]
        N["Notification in your<br/>activity feed"]
    end

    Actions --> You
```

You won't get notified about your own actions — liking your own clip or commenting on it stays quiet. Notifications are automatically marked as read when you open the notifications page.

## Comments & Mentions

Comments support @mentions. Start typing `@` and a suggestion list pops up with matching usernames. When you mention someone, they get a dedicated mention notification so they don't miss it.

## Profiles

Each profile shows your avatar, display name, bio, and when you joined. Below that are two tabs:

- **Clips** -- Everything you've posted
- **Reposts** -- Clips from other people that you've reposted

Visitors can see your follower and following counts, and tap them to see the full lists. If it's your own profile, there's a link to settings where you can update your username, display name, bio, and privacy.

## Pages Overview

| Page | What it does |
|---|---|
| Sign In | Google login with one tap |
| Onboarding | Pick your username (auto-generated, editable) |
| Feed | Browse Discover and Following tabs |
| Create | Search → Trim → Publish flow |
| Search | Find other users by name or username |
| Profile | View anyone's clips, reposts, and stats |
| Notifications | See all activity — likes, comments, reposts, follows, mentions |
| Settings | Edit profile, toggle private mode, sign out |

## Built With

| | |
|---|---|
| Next.js 16 | App framework (React 19, App Router) |
| TypeScript | Type safety across the stack |
| PostgreSQL + Prisma | Database and ORM |
| Redis | Caching for feed, counters, and stream URLs |
| NextAuth | Google OAuth authentication |
| React Query | Client-side data fetching and caching |
| Tailwind CSS | Styling |
| Framer Motion | Animations and transitions |
| Zod | Input validation |
| HugeIcons | Iconography |
| SoundCloud + YouTube Music APIs | Song search and audio streaming |
| web-haptics | Mobile haptic feedback |

## Getting Started

### Prerequisites

- Node.js 22 (same version as CI and the Docker image)
- Docker (runs Postgres and Redis locally)
- Google OAuth credentials

### Environment Variables

Copy `.env.example` to `.env` and fill it in. It lists every variable the app and the `yt-stream` service read, with comments.

```bash
cp .env.example .env
```

### Run Locally

Start Postgres and Redis in Docker, then run the app on your machine:

```bash
docker compose up -d
npm install
npx prisma migrate dev
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Run the Whole Stack in Docker

```bash
docker compose --profile full up --build
```

This starts Postgres and Redis, runs `prisma migrate deploy` as a one-off `migrate` container, then starts `yt-stream` and the Next.js app. The app image is a multi-stage build with Next.js standalone output and runs as a non-root user. `GET /api/health` is the app's health check.

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and every push to `master`:

1. **Lint, types, migrations, build:** `npm run lint`, `tsc --noEmit`, `prisma migrate deploy` against a throwaway Postgres, a check that `schema.prisma` matches the migrations, then `next build`.
2. **Docker images:** builds the `app` and `yt-stream` images. On `master` they are pushed to GitHub Container Registry as `ghcr.io/therealrajdeep/pinear-app` and `ghcr.io/therealrajdeep/pinear-yt-stream`, tagged with the commit SHA and `latest`.

Deployments are unchanged: Vercel deploys the app and Railway deploys `yt-stream`.

**Note on `yt-dlp`:** the `yt-stream` image installs `yt-dlp` from its master branch at build time and again on every container start. This is deliberate. YouTube changes often and stable `yt-dlp` releases lag behind, so the service always runs the newest extractor. The cost is that two builds of the same commit can behave differently.
