# Ryo Yamada AI Chat

A mobile-friendly Indonesian roleplay chat experience with account login and local AI inference in the browser.

## Stack
- Next.js App Router + TypeScript
- Supabase Auth (email/password)
- WebLLM running Qwen2.5-1.5B-Instruct locally through WebGPU
- Browser-side conversation history (isolated by Supabase user ID)

## Local setup
1. Copy `.env.example` to `.env.local`.
2. Create a Supabase project and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. In Supabase Authentication, enable Email + Password. Configure the site's URL and allowed redirect URLs.
4. Install dependencies and run:
   ```bash
   npm install
   npm run dev
   ```

## AI model
- The app uses `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` through WebLLM.
- Inference runs in the visitor's browser/device. No Pollinations account, API key, or paid inference endpoint is required.
- A WebGPU-compatible browser and supported GPU are required. Android WebGPU support depends on the phone, browser version, and GPU driver.
- The model files are downloaded the first time the user activates local AI and cached by the browser. The first load can take time and uses device storage/data; later visits may reuse the cache.
- Local model inference does not automatically browse the internet. Live web search is a separate feature and is not included in this local-model integration.

## Deploy on Vercel
Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, then deploy.

## Important
- Chat messages are stored in the user's browser on that device, not synced across devices.
- Do not commit real credentials or secret keys.
