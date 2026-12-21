-- Half-day annual leave: opt-in per company; a request with dayPart counts 0.5 working days.
CREATE TYPE "LeaveDayPart" AS ENUM ('MORNING', 'AFTERNOON');

ALTER TABLE "company_configurations" ADD COLUMN "allowHalfDayAnnualLeave" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "leave_requests" ADD COLUMN "dayPart" "LeaveDayPart";
