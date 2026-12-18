# Homekind Mobile MVP

This project includes an Expo mobile app and a Node.js API backed by PostgreSQL. Customers can browse teaser listings, verify their phone and email, and subscribe for full property details and owner contact options. Owners see aggregate listing visitor counts, but not visitor identities. New listings stay pending until an administrator reviews them.

## What works and what still needs credentials

- **Database:** PostgreSQL through Prisma ORM 7.
- **SMS:** MSG91 OTP when configured. Development mode prints a temporary code in the API terminal; it sends no SMS and does not return the code to the phone.
- **Accounts:** MSG91 phone and email verification. Broker accounts need separate admin verification before their listings can be approved.
- **Listings:** public teaser access for approved inventory; full details and advertiser contact options require an active Razorpay subscription.
- **Saved homes and enquiries:** stored against user and listing records in PostgreSQL.
- **Subscriptions:** quarterly/half-year plans; customers ₹199/₹299, owners and brokers ₹499/₹699.
- **Owner insights:** unique visitor counts are aggregated by listing. Visitor identity is not exposed to owners.
- **Still manual:** an admin must check identity/authority evidence and approve or reject listings. The code does not yet collect government ID, property title, or broker documents, and “reviewed” is not a title guarantee.

## Requirements to install

- Node.js 22.18+ on the Node 22 line (or another Prisma-supported Node line). The current machine's Node 22.22.3 meets this requirement.
- npm (included with Node.js).
- PostgreSQL. Docker Desktop is present on the current machine, but its engine is not running. Start Docker Desktop before using the included Compose file. Alternatively use a PostgreSQL connection string from your database provider.
- Expo Go on an Android or iPhone for phone testing. iOS Simulator needs macOS and Xcode; Android emulator needs Android Studio.
- Internet for npm packages and sample property photos.
- **For real SMS:** MSG91 auth key and an OTP template ID.
- **For email verification:** the MSG91 auth key, an email template ID, and a sender address on a verified domain.
- **For subscriptions:** Razorpay API keys, webhook secret, and four configured plan IDs.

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
5. To list a home, choose **Owner / landlord** in the listing verification step. If your profile currently says **CUSTOMER**, the app updates it to **OWNER** when you submit. The listing then enters admin review before appearing in public search. Brokers must already be broker-verified to submit.

## 5. Configure MSG91 and Razorpay

Keep all provider credentials in `api/.env`; never add them to the Expo app or an `EXPO_PUBLIC_` variable.

- **MSG91:** set `SMS_MODE=msg91`, `MSG91_AUTH_KEY`, and an approved `MSG91_TEMPLATE_ID` for SMS OTP. In non-production, set `MSG91_TEMPLATE_ID=dev_mock_template` to skip MSG91 and print test OTPs in the API terminal; this placeholder is rejected in production. Set `MSG91_EMAIL_TEMPLATE_ID` and `MSG91_FROM_EMAIL` for email verification. Configure the templates with the six-digit OTP variable and verify the sender domain. Email codes expire after ten minutes and allow up to five attempts.
- **Razorpay:** create four plans with INR amounts: customer ₹199 quarterly and ₹299 half-yearly; owner/broker ₹499 quarterly and ₹699 half-yearly. Configure each as a monthly plan with interval 3 or 6. Set the corresponding `RAZORPAY_PLAN_CUSTOMER_QUARTERLY`, `RAZORPAY_PLAN_CUSTOMER_HALFYEARLY`, `RAZORPAY_PLAN_OWNER_QUARTERLY`, and `RAZORPAY_PLAN_OWNER_HALFYEARLY` IDs, plus `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.

Configure Razorpay webhooks to call `POST /api/webhooks/razorpay` for subscription lifecycle events: `subscription.activated`, `subscription.charged`, `subscription.updated`, `subscription.authenticated`, `subscription.paused`, `subscription.resumed`, `subscription.halted`, `subscription.cancelled`, and `subscription.completed`. The API validates the signature and synchronizes subscription access. After checkout, users can refresh the status in the app.

## Admin dashboard and verification review

Start the API, then open **`http://localhost:4000/admin/`** in a browser on the same computer. For a remote VS Code/Codespaces session, open the forwarded port 4000 URL and add `/admin/` (for example, `https://<forwarded-api-address>/admin/`). In the dashboard, enter the same API address and the `ADMIN_API_KEY` from `mobile-app/api/.env`, then choose **Load review queue**. Keep the key private; it stays in the current browser tab and is not saved.

The dashboard shows pending advertisements and brokers awaiting verification. Admins can approve or reject listings and mark broker accounts verified after checking their credentials. The API routes remain available for scripted use. For example:

```powershell
$headers = @{ 'x-admin-key' = 'YOUR_ADMIN_API_KEY' }
$body = @{ status = 'ACTIVE' } | ConvertTo-Json
Invoke-RestMethod -Method Patch -Uri 'http://localhost:4000/api/admin/listings/LISTING_ID/review' -Headers $headers -ContentType 'application/json' -Body $body
```

List the pending moderation queue with `GET /api/admin/listings?status=PENDING`; list brokers awaiting credential checks with `GET /api/admin/brokers/pending`. Reject with a review reason by sending `{ "status": "REJECTED", "reason": "Please provide evidence of authority to advertise this property." }`. For brokers, verify their credentials first using `PATCH /api/admin/users/USER_ID/verify-broker` with the same header. Listing decisions are recorded in the `ListingReview` table. Phone OTP confirms control of a phone number only. The app does not collect or store identity, ownership, authorization, or broker evidence yet, so admins must check that evidence outside the app/dashboard before approving.

## API routes

- `POST /api/auth/request-code`, `POST /api/auth/verify-code` — send and verify MSG91 or development phone OTP.
- `POST /api/auth/signup` — create an account and send its required email verification code.
- `POST /api/auth/email/request-code`, `POST /api/auth/email/verify-code` — verify email and issue a session token.
- `GET /api/me`, `PATCH /api/me` — profile and account role.
- `GET /api/listings`, `GET /api/listings/:id` — published inventory. Teaser details are public; full details and advertiser contacts require an active subscription. Optional filters: `kind=Rent|Sale`, `city`, `locality`, `bedrooms`.
- `GET /api/me/listings`, `POST /api/listings`, `PATCH /api/listings/:id`, `DELETE /api/listings/:id` — listing CRUD; owner-only mutations. Owner listings include aggregate unique-view counts, not identities.
- `GET /api/me/saved`, `PUT /api/me/saved/:listingId`, `DELETE /api/me/saved/:listingId` — saved homes.
- `POST /api/listings/:id/enquiries`, `GET /api/me/enquiries` — create and read enquiries.
- `GET /api/me/subscription`, `POST /api/me/subscription`, `POST /api/me/subscription/cancel` — check access, create checkout, and cancel renewal at the period end.
- `POST /api/webhooks/razorpay` — validate and synchronize subscription lifecycle events.
- `GET /api/admin/listings?status=PENDING`, `GET /api/admin/brokers/pending` — admin queues.
- `PATCH /api/admin/listings/:id/review`, `PATCH /api/admin/users/:id/verify-broker` — admin review.
- `GET /api/health` — API/database status.

## Notes before a public launch

Use HTTPS for the API, rotate development secrets, restrict CORS, add persistent admin identities and a moderation audit trail, document ID/property evidence retention, set SMS abuse controls and delivery budgets, add image upload storage, and review local privacy and real-estate requirements. Sample records are fictional. Bengaluru remains a proposed launch city pending confirmation.
