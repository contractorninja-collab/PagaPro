-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- AlterEnum
ALTER TYPE "NotificationChannel" ADD VALUE 'WHATSAPP';

-- AlterEnum


ALTER TYPE "NotificationTopic" ADD VALUE 'SALARY_PAID';
ALTER TYPE "NotificationTopic" ADD VALUE 'LEAVE_DECIDED';

-- AlterTable
ALTER TABLE "company_configurations" ADD COLUMN     "notifyEmployeesWhatsApp" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "whatsappConsentAt" TIMESTAMP(3),
ADD COLUMN     "whatsappConsentRecordedById" TEXT;

-- AlterTable
ALTER TABLE "notification_outbox" ADD COLUMN     "dedupeKey" TEXT,
ADD COLUMN     "employeeId" TEXT,
ADD COLUMN     "providerMessageId" TEXT,
ADD COLUMN     "recipient" VARCHAR(20),
ADD COLUMN     "sentAt" TIMESTAMP(3),
ADD COLUMN     "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "payrolls" ADD COLUMN     "salariesPaidById" TEXT,
ADD COLUMN     "salariesPaidOn" DATE,
ADD COLUMN     "salariesPaidRecordedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "notification_outbox_dedupeKey_key" ON "notification_outbox"("dedupeKey");

-- CreateIndex
CREATE INDEX "notification_outbox_status_scheduledFor_idx" ON "notification_outbox"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "notification_outbox_employeeId_idx" ON "notification_outbox"("employeeId");

-- AddForeignKey
ALTER TABLE "payrolls" ADD CONSTRAINT "payrolls_salariesPaidById_fkey" FOREIGN KEY ("salariesPaidById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

