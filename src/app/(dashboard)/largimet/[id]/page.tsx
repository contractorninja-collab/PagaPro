import { redirect } from "next/navigation";
import { requireCompanyContextPage } from "@/server/company-context";

type Props = { params: Promise<{ id: string }> };

/** Old detail URL: cases now open inside the Largimet workspace. */
export default async function LargimetDetailPage({ params }: Props) {
  await requireCompanyContextPage();
  const { id } = await params;
  redirect(`/largimet?rasti=${encodeURIComponent(id)}`);
}
