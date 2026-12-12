# Ryo Yamada AI Chat

A mobile-friendly Indonesian roleplay chat experience with account login and per-account local conversation history.

## Stack
- Next.js App Router + TypeScript
- Supabase Auth (email/password)
- Pollinations OAuth 2.1 Authorization Code + PKCE (BYOP)
- Browser-side conversation history (isolated by Supabase user ID)

## Local setup
1. Copy `.env.example` to `.env.local`.
2. Create a Supabase project and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. In Supabase Authentication, enable Email + Password. Configure the site's URL and allowed redirect URLs.
4. Register a Pollinations App Key at https://enter.pollinations.ai/keys. Add the exact deployed origin as an OAuth redirect URI. Set its public `pk_...` App Key as `NEXT_PUBLIC_POLLINATIONS_CLIENT_ID`.
5. Install dependencies and run:
   ```bash
   npm install
   npm run dev
   ```

## Deploy on Vercel
Import this GitHub repository, set the three environment variables above, then deploy. The Pollinations redirect URI must exactly match the Vercel production origin (and preview origins if used).

## Important
- No developer Pollinations secret key is stored in this repository.
- Each user connects their own Pollinations account and authorizes usage. Requests spend from that user's Pollinations balance and are subject to their approved budget/expiry.
- The OAuth access token is kept in sessionStorage for the current browser tab only; it is not stored in localStorage or sent to our server.
- Conversation history currently stays in the user's browser on that device. The SQL schema in `supabase/schema.sql` is a secure starting point for future cross-device sync; sync is not yet wired into the UI.
- Do not commit real credentials or secret keys.
