# Host the GBTF backend on Hostinger

For the meantime, host the API and web app on `https://app.gbtfinafrica.com`.

PostgreSQL remains the source of truth. Hostinger Web and Cloud plans do not host PostgreSQL, so `DATABASE_URL` must point to a PostgreSQL database that the Node.js app can reach. For Neon, use the pooled URL for `DATABASE_URL` and the direct URL for `DIRECT_URL`.

## Hostinger Node.js settings

- Domain: `app.gbtfinafrica.com`
- Application root: `./`
- Framework: Express
- Node.js: 22
- Build command: None. The root `postinstall` script installs and compiles the API, then exports the web app.
- Entry file: `server/dist/index.js`

## Required environment variables

Set these in the Hostinger Node.js dashboard. Do not commit them.

- `NODE_ENV=production`
- `PORT` as provided by Hostinger
- `DATABASE_URL`
- `DIRECT_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `CORS_ORIGIN=*`
- `FILE_STORAGE_DIR=./storage`

Public demonstration photographs are stored in `server/media` and copied into the storage folder when the API starts, so sliding images stay available after a Hostinger deploy.
- `SMTP_HOST=smtp.hostinger.com`
- `SMTP_PORT=465`
- `SMTP_SECURE=true`
- `SMTP_USER=gbtf@gbtfinafrica.com`
- `SMTP_PASS` the mailbox password
- `SMTP_FROM=GBTF App <gbtf@gbtfinafrica.com>`
- `APP_PUBLIC_URL=https://app.gbtfinafrica.com`
- `JOTFORM_API_KEY`
- `JOTFORM_SYNC_ENABLED=true`

## Web app

`https://app.gbtfinafrica.com` serves the GBTF web app. Super Admin stays at `https://app.gbtfinafrica.com/admin-ui/`.

## Mobile app

After the API is live, set `EXPO_PUBLIC_API_URL=https://app.gbtfinafrica.com` for Expo and store builds.
