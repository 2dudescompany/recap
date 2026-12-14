# Meet AI

SaaS video calling platform where users interact in real-time with customized Grok-2 AI agents (language tutors, startup hustle coaches, interview prep leads), built with Next.js 15.3.2, React 19, Supabase, Razorpay, Stream Video & Chat, xAI Grok, and Inngest.

## Stack

- **Framework**: Next.js 15.3.2 (App Router, Turbopack, Server Actions) & React 19
- **Database & Auth**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`) with PostgreSQL RLS policies
- **Payments & Gating**: Razorpay Subscriptions + HMAC-SHA256 Webhook verification
- **AI Intelligence**: xAI Grok (`grok-2` at `https://api.x.ai/v1`) via `openai` SDK & `@inngest/agent-kit`
- **Real-Time Video & Chat**: `@stream-io/video-react-sdk`, `@stream-io/node-sdk`, `stream-chat`, `stream-chat-react`
- **Background Jobs**: Inngest (`3.37.0`) + `jsonl-parse-stringify`
- **UI**: Tailwind CSS v4, Shadcn UI primitives, Lucide React, Dicebear avatars, TanStack React Query

## Setup

1. **Install dependencies** (requires Node.js 20+):
   ```bash
   npm install --legacy-peer-deps
   ```

2. **Apply the Supabase Database Schema**:
   Run `supabase/migrations/0001_initial_schema.sql` in the Supabase SQL Editor (or via `supabase db push`).
   Enable Email/Password and Google/GitHub OAuth providers in **Supabase Authentication → Providers**, and add `http://localhost:3000/auth/callback` to Redirect URLs.

3. **Configure `.env.local`**:
   Populate the keys in `.env.local` (see `.env.example` for reference).

4. **Run locally**:
   ```bash
   npm run dev
   ```
   In a second terminal, run the Inngest dev server for background transcript processing:
   ```bash
   npx inngest-cli@latest dev
   ```
