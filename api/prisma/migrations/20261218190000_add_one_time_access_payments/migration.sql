CREATE TABLE "AccessPayment" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "razorpayOrderId" TEXT NOT NULL,
  "razorpayPaymentId" TEXT,
  "planCode" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" TEXT NOT NULL,
  "currentPeriodEndsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AccessPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AccessPayment_razorpayOrderId_key"
  ON "AccessPayment"("razorpayOrderId");
CREATE UNIQUE INDEX "AccessPayment_razorpayPaymentId_key"
  ON "AccessPayment"("razorpayPaymentId");
CREATE INDEX "AccessPayment_userId_status_currentPeriodEndsAt_idx"
  ON "AccessPayment"("userId", "status", "currentPeriodEndsAt");

ALTER TABLE "AccessPayment"
  ADD CONSTRAINT "AccessPayment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
