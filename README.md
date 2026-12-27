# MatchMyNest

MatchMyNest includes an Expo mobile app and a Node.js API backed by PostgreSQL. Customers can browse teaser listings, verify their phone and email, and buy an access pass for full property details and owner contact options. Owners see aggregate listing visitor counts, but not visitor identities. New listings stay pending until an administrator reviews them.

## What works and what still needs credentials

- **Database:** PostgreSQL through Prisma ORM 7.
- **SMS:** MSG91 OTP when configured. Development mode prints a temporary code in the API terminal; it sends no SMS and does not return the code to the phone.
- **Accounts:** MSG91 phone and email verification. Accounts are customers or owners.
- **Listings:** public teaser access for approved inventory; full details and advertiser contact options require an unexpired Razorpay access pass.
- **Saved homes and enquiries:** stored against user and listing records in PostgreSQL.
- **Access passes:** one-time quarterly/half-year purchases; customers ₹199/₹299, owners ₹499/₹699. Owners need an active Owner pass to submit new listings.
- **Owner insights:** unique visitor counts are aggregated by listing. Visitor identity is not exposed to owners.
- **Still manual:** an admin must check identity/authority evidence and approve or reject listings. The code does not yet collect government ID or property title documents, and “reviewed” is not a title guarantee.

## Requirements to install

- Node.js 22.18+ on the Node 22 line (or another Prisma-supported Node line). The current machine's Node 22.22.3 meets this requirement.
- npm (included with Node.js).
- PostgreSQL. Docker Desktop is present on the current machine, but its engine is not running. Start Docker Desktop before using the included Compose file. Alternatively use a PostgreSQL connection string from your database provider.
- Expo Go on an Android or iPhone for phone testing. iOS Simulator needs macOS and Xcode; Android emulator needs Android Studio.
- Internet for npm packages and sample property photos.
- **For real SMS:** MSG91 auth key and an OTP template ID.
- **For email verification:** the MSG91 auth key, an email template ID, and a sender address on a verified domain.
- **For Razorpay test payments:** Test Mode API keys and a webhook secret. No Razorpay plans need to be created.

## 1. Start PostgreSQL

From the `mobile-app/api` folder:

```sh
docker compose up -d db
```

If PostgreSQL is already installed or hosted, skip Docker and put its connection string in the API `.env` instead. If running the API inside a remote Codespace/container, `localhost` refers to that remote environment; use a database reachable from that environment.

## 2. Configure and start the API

Open a terminal in `mobile-app/api`:

```powershell
Copy-Item .env.example .env
npm install
```

Edit `.env`. Replace `JWT_SECRET` and `ADMIN_API_KEY` with long random values. Keep `SMS_MODE=dev` for local OTP testing or set it to `msg91` and configure MSG91 credentials. Configure MSG91 email and Razorpay as below. The included local database URL matches the Docker Compose database.

Then create the database tables and sample listings:

```sh
npx prisma generate
npx prisma migrate dev
npm run db:seed
npm run dev
```

The API listens on all interfaces at port `4000`. Check `http://localhost:4000/api/health`; it should report `database: connected`. Leave this terminal running.

## 3. Point the mobile app at the API

In a second terminal, open the `mobile-app` folder:

```powershell
Copy-Item .env.example .env
npm install
npx expo install expo-secure-store
npm start
```

Set `EXPO_PUBLIC_API_URL` in `mobile-app/.env` before starting Expo:

- Phone and API on the **same Wi-Fi**: use the computer's LAN address, such as `http://192.168.1.25:4000` (not `localhost`, which means the phone itself).
- **Codespaces/remote VS Code**: forward API port `4000`, set the URL to its forwarded HTTPS address, and make it reachable from the phone. Also make sure the Expo Metro server is reachable; `npx expo start --tunnel` can help with the Metro connection.
- Android emulator on the same computer: `http://10.0.2.2:4000` is usually the host machine.

Scan the Expo QR code with Expo Go. If the API is unavailable, the app displays the connection error in the listing area.

## 4. Try development SMS sign-in

1. In the app, choose **Profile → Continue with phone**.
2. Enter an E.164 number, such as `+919876543210`, then select **Send verification code**.
3. In development mode, read the temporary SMS code from the API terminal. No SMS is sent in that mode.
4. For a new account, enter your name, email, and account role. Verify the email code sent by MSG91 to receive a signed session token; the app stores it in device secure storage.
5. To list a home, choose **Owner** at signup or in your profile. Selecting **List** switches a Customer account to Owner and checks for an active Owner access pass. Buy a quarterly or half-year Owner pass before submitting; the listing then enters admin review before appearing in public search.

## 5. Configure MSG91 and Razorpay test mode

Keep all provider credentials in `api/.env`; never add them to the Expo app or an `EXPO_PUBLIC_` variable.

- **MSG91:** set `SMS_MODE=msg91`, `MSG91_AUTH_KEY`, and an approved `MSG91_TEMPLATE_ID` for production SMS OTP. In local development, `SMS_MODE=dev` prints a random test code in the API terminal. The staging service instead accepts a fixed code only for explicitly allowlisted test phone numbers; it never returns that code in an API response. Set `MSG91_EMAIL_TEMPLATE_ID` and `MSG91_FROM_EMAIL` for email verification. Configure the email template with the six-digit OTP variable and verify the sender domain. Email codes expire after ten minutes and allow up to five attempts.
- **Razorpay:** switch the Dashboard to **Test Mode**, generate a test API key pair, and set `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, and `RAZORPAY_KEY_SECRET` in `api/.env`. Test keys use the `rzp_test_` prefix; the API rejects keys that do not match the configured mode. Enable automatic payment capture because access is granted only for captured payments. Configure the Test Mode webhook at `POST /api/webhooks/razorpay`, set its secret as `RAZORPAY_WEBHOOK_SECRET`, and subscribe to `payment.captured` and `payment.failed`. A public HTTPS URL or tunnel is needed for Razorpay to reach a local API; the app can also refresh payment status from the Orders API.

The app creates one-time INR orders for the quarterly and half-year access passes; no Razorpay subscription plans or auto-renewals are used. A captured payment unlocks listing details for three or six months. For web, Standard Checkout is loaded from Razorpay. Expo Go cannot load the native Razorpay SDK. For web checkout testing, run `npm run web`. For Android on a development machine, run `npx expo run:android`. On macOS with Xcode, iOS can be built with `npx expo run:ios`.

On Windows, use an EAS iOS development build for a physical iPhone: install `expo-dev-client` (already included), run `npx eas-cli@latest login` and `npx eas-cli@latest init`, then `npx eas-cli@latest build --profile development --platform ios`. Install the resulting build on the registered iPhone and run `npx expo start --dev-client`. An Apple Developer account and device provisioning are required. The iOS bundle identifier is configured in `app.json`.

Configure the Test Mode Razorpay webhook to call `POST /api/webhooks/razorpay` for `payment.captured` and `payment.failed`. The API validates the webhook signature and synchronizes payment status. After checkout, users can refresh access in the app.

## Admin dashboard and verification review

Start the API, then open **`http://localhost:4000/admin/`** in a browser on the same computer. For a remote VS Code/Codespaces session, open the forwarded port 4000 URL and add `/admin/` (for example, `https://<forwarded-api-address>/admin/`). The dashboard uses the API address from the page URL automatically. Paste the actual `ADMIN_API_KEY` value from that same API environment—not the variable name—then choose **Connect and load data**. Keep the key private; it stays in the current browser tab and is not saved.

The dashboard retains the pending-advertisement approval/rejection queue and adds read-only, paginated lists for users/owners, properties, enquiries, access payments, subscriptions, listing views, and review history. Contact details are visible to anyone who has the admin key. OTP challenges and authentication secrets are never shown. Admins can approve or reject listings after checking the supplied evidence outside the dashboard. The API routes remain available for scripted use. For example:

```powershell
$headers = @{ 'x-admin-key' = 'YOUR_ADMIN_API_KEY' }
$body = @{ status = 'ACTIVE' } | ConvertTo-Json
Invoke-RestMethod -Method Patch -Uri 'http://localhost:4000/api/admin/listings/LISTING_ID/review' -Headers $headers -ContentType 'application/json' -Body $body
```

List the pending moderation queue with `GET /api/admin/listings?status=PENDING`. Reject with a review reason by sending `{ "status": "REJECTED", "reason": "Please provide evidence of authority to advertise this property." }`. Listing decisions are recorded in the `ListingReview` table. Phone OTP confirms control of a phone number only. The app does not collect or store identity, ownership, or authorization evidence yet, so admins must check that evidence outside the app/dashboard before approving.

## API routes

- `POST /api/auth/request-code`, `POST /api/auth/verify-code` — send and verify MSG91, development, or staging-allowlisted phone OTP.
- `POST /api/auth/signup` — create an account and send its required email verification code.
- `POST /api/auth/email/request-code`, `POST /api/auth/email/verify-code` — verify email and issue a session token.
- `GET /api/admin/records/:section?limit=50&offset=0` — key-protected, paginated business records (`users`, `listings`, `enquiries`, `access_payments`, `subscriptions`, `listing_views`, `listing_reviews`).
- `GET /api/me`, `PATCH /api/me` — profile and account role.
- `GET /api/listings`, `GET /api/listings/:id` — published inventory. Teaser details are public; full details and advertiser contacts require an unexpired access pass. Optional filters: `kind=Rent|Sale`, `city`, `locality`, `bedrooms`.
- `GET /api/me/listings`, `POST /api/listings`, `PATCH /api/listings/:id`, `DELETE /api/listings/:id` — listing CRUD; owner-only mutations. Owner listings include aggregate unique-view counts, not identities.
- `GET /api/me/saved`, `PUT /api/me/saved/:listingId`, `DELETE /api/me/saved/:listingId` — saved homes.
- `POST /api/listings/:id/enquiries`, `GET /api/me/enquiries` — create and read enquiries.
- `GET /api/me/access`, `POST /api/me/access/orders`, `POST /api/me/access/verify` — check access, create a one-time order, and verify captured payment.
- `POST /api/me/subscription/cancel` — cancel renewal for legacy recurring subscriptions only.
- `POST /api/webhooks/razorpay` — validate payment webhook signatures and synchronize captured/failed payments (and legacy subscription events).
- `GET /api/admin/listings?status=PENDING` — admin listing queue.
- `PATCH /api/admin/listings/:id/review` — admin listing review.
- `GET /api/health` — API/database status.

## Deploy a shared Android test build

The APK needs a reachable API and database; it cannot use an API running on a computer that is off. For a hosted test, this repository includes a Render Blueprint with separate production and staging API services. Create a **separate Neon database or branch for staging**; never point the staging service at the production database. Set each service's `DATABASE_URL` to its own database connection string (including `sslmode=require`). The Blueprint runs Prisma migrations on startup and generates separate `JWT_SECRET` and `ADMIN_API_KEY` values.

The staging service has `ENABLE_MOCK_OTP=true` and `SMS_MODE=dev`. In its Render environment, set:

- `STAGING_OTP_CODE` to a six-digit test code, and `STAGING_OTP_PHONE_ALLOWLIST` to one or more dedicated E.164 test numbers separated by commas.
- `MSG91_AUTH_KEY`, `MSG91_EMAIL_TEMPLATE_ID`, and `MSG91_FROM_EMAIL` so new staging accounts can complete the existing email-verification step.

The fixed phone code works only on the staging service, only for numbers in its allowlist, and only after requesting a code. It expires after ten minutes, allows up to five attempts, and is consumed after successful verification. Use test numbers and a separate staging database; do not include real customer numbers or production data. Testers need to receive the code through a private channel. The app still asks for this phone code first; the MSG91 email code verifies the account afterward. The staging service does not send SMS and does not expose OTPs in responses or headers.

Production SMS remains blocked until a real approved MSG91 OTP template is configured. Razorpay variables are configured for Test Mode; enter test keys and a webhook secret in the staging service to test checkout. Add Cloudinary credentials if testers need to upload listing photos or videos. Keep all provider secrets in the hosting dashboard, never in the mobile app or Git.

The preview service runs the idempotent sample-data seed after migrations on startup, so the fresh test database includes demo listings without needing a paid Render shell.

Set `EXPO_PUBLIC_API_URL` in the EAS `preview` environment to the **staging** API URL shown by Render, then build and share an internal Android preview:

```sh
npx eas-cli@latest build --profile preview --platform android
```

Free hosting instances may sleep when idle, so the first API request can take longer. The Android build itself runs on EAS; testers do not need your computer or Expo Metro server running. Do not disable MSG91 Authkey IP security as a precaution; staging SMS uses no MSG91 request. If MSG91 email requests later fail with a specific IP restriction error, address that with MSG91 using the hosting plan's supported IP controls rather than broadly disabling the restriction.

## Notes before a public launch

Use HTTPS for the API, rotate development secrets, restrict CORS, add persistent admin identities and a moderation audit trail, document ID/property evidence retention, set SMS abuse controls and delivery budgets, add image upload storage, and review local privacy and real-estate requirements. Sample records are fictional. Bengaluru remains a proposed launch city pending confirmation.
