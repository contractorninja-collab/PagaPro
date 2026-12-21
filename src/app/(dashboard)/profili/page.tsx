import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { AccountPageClient } from "@/modules/account/components/account-page-client";
import { loadAccountOverview } from "@/modules/account/services/account-service";
import { requireCompanyContextPage } from "@/server/company-context";

export const metadata: Metadata = {
  title: "Profili im",
};

export default async function ProfiliPage() {
  const { user, companyId } = await requireCompanyContextPage();
  const overview = await loadAccountOverview(user.id, companyId);
  if (!overview) redirect("/hyrje");

  return (
    <>
      <AppSubBar title="Profili im" description="Llogaria juaj në PagaPRO: fotografia, emri, kompanitë dhe siguria." />
      <AccountPageClient overview={overview} />
    </>
  );
}
