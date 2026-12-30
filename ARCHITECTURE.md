# Architecture

## Current transition

The published Android app is still the Jotform WebView. The working tree now has a native shell with Home, Reports, Resources, and Profile. Native reports, travel requests, trainer details, phone beneficiary logs, calendar events, Statement of Faith acceptances, and contract signatures save to PostgreSQL. The original Jotform pages remain available as a fallback.

## Target

Mobile app and the super admin dashboard call the GBTF API. PostgreSQL is the permanent source of truth. Jotform is a backend-only integration that can be disabled later. Historical import waits until `JOTFORM_API_KEY` is set on the server.

## Brand

The native interface uses the current Play icon colours:

- Purple `#9111FF`
- Gold `#FDC200`
- White `#FFFFFF`

## Hosting

The backend is planned for `https://app.gbtfinafrica.com` on Hostinger for the meantime. PostgreSQL remains the source of truth and must be reachable from that Node.js app. Local PostgreSQL and the local API are the current development setup. Expo is used for the mobile app.
