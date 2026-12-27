UPDATE "User"
SET "role" = 'OWNER'
WHERE "role" = 'BROKER';

ALTER TABLE "User"
  DROP COLUMN "companyName",
  DROP COLUMN "brokerVerifiedAt";

ALTER TABLE "User"
  ALTER COLUMN "role" DROP DEFAULT;

ALTER TYPE "UserRole" RENAME TO "UserRole_old";

CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'OWNER', 'ADMIN');

ALTER TABLE "User"
  ALTER COLUMN "role" TYPE "UserRole"
  USING ("role"::text::"UserRole");

ALTER TABLE "User"
  ALTER COLUMN "role" SET DEFAULT 'CUSTOMER';

DROP TYPE "UserRole_old";
