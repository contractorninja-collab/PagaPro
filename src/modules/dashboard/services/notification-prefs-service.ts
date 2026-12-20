import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { ALL_NOTIFICATIONS_ON, type NotificationPrefs } from "../helpers/notification-prefs";

/** The company's Njoftimet switches; everything on until it saves Konfigurimet. */
export const loadNotificationPrefs = cache(async (companyId: string): Promise<NotificationPrefs> => {
  const c = await prisma.companyConfiguration.findUnique({
    where: { companyId },
    select: {
      notifyContractExpiring: true,
      notifyPayrollReminders: true,
      notifyLeaveApprovals: true,
      notifyEmployeeWarnings: true,
    },
  });
  if (!c) return ALL_NOTIFICATIONS_ON;
  return {
    contracts: c.notifyContractExpiring,
    payroll: c.notifyPayrollReminders,
    leave: c.notifyLeaveApprovals,
    employees: c.notifyEmployeeWarnings,
  };
});
