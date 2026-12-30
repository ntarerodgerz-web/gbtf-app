# Host the GBTF backend on Hostinger

For the meantime, host the API on a `gbtfinafrica.com` subdomain, for example `https://api.gbtfinafrica.com`.

`api.gbtfinafrica.com` is not created yet. Hostinger hPanel login is required to add the subdomain, upload the `server` app, and set environment variables. Hostinger Web and Cloud plans do not host PostgreSQL, so `DATABASE_URL` must point to a PostgreSQL database the Node.js app can reach.

PostgreSQL remains the source of truth. Hostinger Web and Cloud plans do not host PostgreSQL, so `DATABASE_URL` must point to a PostgreSQL database that the Node.js app can reach.

## Hostinger Node.js settings

- Domain: `api.gbtfinafrica.com`
- Application root: `server`
- Framework: Express
- Node.js: 20 or 22
- Build command: `npm install && npx prisma generate && npm run build && npx prisma migrate deploy`
- Start command: `npm start`
- Entry file: `dist/index.js`

## Required environment variables

Set these in the Hostinger Node.js dashboard. Do not commit them.

- `NODE_ENV=production`
- `PORT` as provided by Hostinger
- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `CORS_ORIGIN=*`
- `FILE_STORAGE_DIR=./storage`
- `SMTP_FROM=GBTF App <noreply@gbtfinafrica.com>`

## Mobile app

After the API is live, set `EXPO_PUBLIC_API_URL=https://api.gbtfinafrica.com` for Expo and store builds.
