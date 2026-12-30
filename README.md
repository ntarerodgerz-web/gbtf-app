# GBTF App

Independent Global Baptist Training Foundation platform.

The current Play Store build remains the Jotform WebView fallback. This repository now also contains:

- a native Expo Router mobile app
- a GBTF backend API
- a PostgreSQL/Prisma data model

## Mobile app

```bash
npm install
npx expo start
```

The native app uses the current purple Play icon. Until native forms are finished, each preserved GBTF page can still open the existing Jotform form or page.

The app opens on the public GBTF home page. Visitors can read published content without signing in. Guest tabs are Home, About, Updates, Events, and More. More includes Create account, Privacy Policy, and Terms of Use. Sign-in is requested only for member services such as reports, contracts, and personal records.

## Backend

```bash
cd server
copy .env.example .env
npm install
npx prisma migrate dev --name init
npx prisma db seed
npm run dev
```

Local API: `http://localhost:4000`

Super admin dashboard: `http://localhost:4000/admin-ui/`

Development super administrator:

- email: `admin@gbtf.local`
- password: `ChangeMeNow!234`

Change that password before any shared or production use.

## Database

PostgreSQL is required. Docker Compose is included for machines that have Docker:

```bash
docker compose up -d
```

On this Windows machine PostgreSQL 16 is installed as the `postgresql-x64-16` service.

## Jotform

Jotform remains an integration, not the permanent store. Set `JOTFORM_API_KEY` in `server/.env` when historical import begins. The API key must never be placed in the mobile app.

## Google Play fallback

Package name: `com.gbtf.app`

The published 1.0.5 WebView app stays available until the native platform is ready to replace it.
