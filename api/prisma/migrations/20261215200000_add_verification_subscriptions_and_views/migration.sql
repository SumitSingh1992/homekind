ALTER TABLE "User"
  ADD COLUMN "email" TEXT,
  ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE TABLE "EmailOtpChallenge" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailOtpChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmailOtpChallenge_userId_createdAt_idx"
  ON "EmailOtpChallenge"("userId", "createdAt");

CREATE TABLE "SubscriptionRecord" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "razorpaySubscriptionId" TEXT NOT NULL,
  "planCode" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
  "currentPeriodEndsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SubscriptionRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SubscriptionRecord_razorpaySubscriptionId_key"
  ON "SubscriptionRecord"("razorpaySubscriptionId");
CREATE INDEX "SubscriptionRecord_userId_status_currentPeriodEndsAt_idx"
  ON "SubscriptionRecord"("userId", "status", "currentPeriodEndsAt");

CREATE TABLE "ListingView" (
  "listingId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "visitCount" INTEGER NOT NULL DEFAULT 1,
  "lastViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ListingView_pkey" PRIMARY KEY ("listingId", "userId")
);

CREATE INDEX "ListingView_listingId_lastViewedAt_idx"
  ON "ListingView"("listingId", "lastViewedAt");

ALTER TABLE "EmailOtpChallenge"
  ADD CONSTRAINT "EmailOtpChallenge_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubscriptionRecord"
  ADD CONSTRAINT "SubscriptionRecord_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListingView"
  ADD CONSTRAINT "ListingView_listingId_fkey"
  FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ListingView_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
