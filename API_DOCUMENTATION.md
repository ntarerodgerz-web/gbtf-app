# API documentation

Base URL: `http://localhost:4000`

## Health

`GET /health`

## Auth

`POST /auth/login`

```json
{ "email": "admin@gbtf.local", "password": "ChangeMeNow!234" }
```

`POST /auth/refresh`

```json
{ "refreshToken": "..." }
```

`POST /auth/logout`

```json
{ "refreshToken": "..." }
```

## Current user

`GET /me`

Requires `Authorization: Bearer <accessToken>`.

## Catalogue

`GET /catalog/pages`

`GET /catalog/roles` requires authentication.

## Reports

`POST /reports` requires `reports.submit`.

The body uses one of `CHURCH_PLANTER_MONTHLY`, `TRAINER_QUARTERLY`, `NATIONAL_COORDINATOR`, `REGIONAL_DIRECTOR`, `CONTINENTAL_DIRECTOR`, or `OTHER`.

`GET /reports/mine` lists the signed-in user's recent reports.

## Travel requests

`POST /travel-requests` requires `travel.submit`.

The API recalculates totals from the recovered GBTF rules: motorcycle gas or bus ticket cost, meal allowance `10 × hotel days`, lodging `cost per night × hotel days`, and funds requested as travel + meal + lodging.

`GET /travel-requests/mine` lists the signed-in user's requests.

## Payments

`POST /payments` records a GBTF Payment Initiation Form. Financial managers and Super Admin can submit.

`GET /payments/mine` lists payments the signed-in user sent or received.

`GET /payments/:id` opens one payment for review.

`POST /payments/:id/sign` lets the funds receiver sign the receipt. After signing, `GET /pdfs/payments/:id` returns the PDF receipt.

## Trainers

`GET /trainers/me`

`PUT /trainers/me`

Trainer photo and family photo uploads use `POST /files`, then `photoFileId` and `familyPhotoFileId` on `PUT /trainers/me`.

## Phone beneficiaries

`POST /phone-beneficiaries` requires `beneficiaries.submit`.

`GET /phone-beneficiaries` lists recent beneficiary logs.

## Events

`GET /events`

`POST /events`

## Files

`POST /files` uploads a photo or image. Requires authentication.

`POST /files/signature` stores signature strokes.

`GET /files/:id` returns a stored file.

## Statement of Faith

`GET /faith`

`POST /faith/accept`

## Contracts

`GET /contracts`

`POST /contracts/sign` requires `contracts.sign`. Both Associate forms remain available as separate templates.

## Super admin

`GET /admin/summary`

`GET /admin/faith-acceptances`

`GET /admin/signed-contracts`

`GET /admin/contracts`

`POST /admin/contracts` adds a contract form.

`PUT /admin/contracts/:id` edits an existing contract table.

`PUT /admin/faith` saves Statement of Faith wording.

`GET /admin/users`

`POST /admin/users` creates a user with roles, country, and region.

`PUT /admin/users/:id` updates status, roles, country, region, and password.

`GET /admin/reports/:id`

`PUT /admin/reports/:id` records a review decision.

`PUT /admin/travel-requests/:id` records a travel review decision.

`GET /admin/events`

`GET /admin/migration`

`POST /admin/migration/discover` imports Jotform forms and submissions when `JOTFORM_API_KEY` is set.

`POST /integrations/jotform/webhook` stores incoming Jotform events.

`GET /catalog/app` returns published branding, menus, pages, announcements, and forms. Unauthenticated visitors receive public items only.

`GET /catalog/forms/:slug?lang=` returns a published form in the requested language.

`POST /catalog/forms/:slug` saves a published custom form. Public forms may be submitted without an account when Super Admin enables public submission. The original language and English translation are stored together.

`GET /public/languages` lists enabled languages.

`GET /public/home?lang=` returns the public home page, translated published content, media, conversations, website, and social links.

`GET /public/conversations/:id?lang=` returns a conversation with translated posts.

`POST /public/conversations/:id/posts` adds a public conversation post and queues translation.

`/admin/cms/*` manages pages, theme, menus, forms, posts, media, and publishing.

`/admin/i18n/*` manages languages, public home sections, translation review, conversations, and visibility.

`/admin/data/*` lists, searches, exports, archives, and audits live records, including original and translated reports.

The dashboard is at `http://localhost:4000/admin-ui/`.
