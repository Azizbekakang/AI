# EduCore-AI

AI-powered multilingual education platform built for Uzbek (Latin), English, and Russian learners.

## Key Capabilities

- **EduCore AI Ustoz**: Server-side Google Gemini API (`@google/genai` Interactions API) with real SSE streaming, multi-conversation history, Socratic/Exam/Math/Code/Essay/Vocabulary modes, multimodal image & PDF upload, voice input, and speech synthesis.
- **Role-Based Platform**: `STUDENT`, `MENTOR`, `TEACHER`, `COURSE_CREATOR`, `MODERATOR`, `ADMIN`, `SUPER_ADMIN`.
- **Learning Ecosystem**: Student Dashboard with Recharts analytics and AI daily study plans, Courses & Lessons with certificates, AI Quiz Generator with timed exams, Digital PDF Books Library, Video Lessons, Competitions & Olympiads, Gamification & Leaderboards, Real-Time WebSocket Mentor Chat, Marketplace & Premium subscriptions (Click / Payme / Uzum order verification flow), Global Search, Notifications, and Admin Analytics Panel with Audit Logs.
- **Security**: `crypto.scrypt` password hashing with random per-user salts, HMAC-SHA256 JWT access tokens held in JS memory, rotating `HttpOnly; Secure; SameSite=None; Partitioned` refresh cookies, Zod validation, rate limiting, Helmet headers, CSRF origin validation, RBAC guards, and first-run Super Admin bootstrap flow.

## Runtime & Database

- **AI Studio Preview Runtime**: Zero-dependency atomic file-backed store (`data/educore.json`) initialized automatically by `server.ts` so the full-stack app runs immediately without Cloud SQL, Supabase, or Firebase.
- **Production PostgreSQL**: Full normalized Prisma schema included at `prisma/schema.prisma`. Configure `DATABASE_URL` in your production environment and run `npx prisma migrate deploy`.

## Local Development

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env
npm run dev
```

## Production Build

```bash
npm run build
NODE_ENV=production npm start
```
