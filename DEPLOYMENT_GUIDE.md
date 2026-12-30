# Deployment guide

Host the API and web app on `https://app.gbtfinafrica.com`. See `HOSTING.md` for Hostinger Node.js settings.

PostgreSQL is the source of truth. Hostinger Web and Cloud plans do not host PostgreSQL, so `DATABASE_URL` must point to an external PostgreSQL database. For Neon, also set `DIRECT_URL` to the unpooled connection string.

After the API is live, set `EXPO_PUBLIC_API_URL=https://app.gbtfinafrica.com` for Expo and store builds.

Keep Play version 1.0.5 available until the native app is released.
