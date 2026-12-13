import { SubNavTabs } from "@/components/layout/sub-nav-tabs";

/**
 * Rregullt / Kontraktor tabs for the Pagat area, drawn at the sub-bar's bottom
 * edge. Rendered only when the company has contractorPayrollEnabled — a
 * single-flow company never sees it.
 */
export function PayrollModeSwitch({ mode }: { mode: "regular" | "kontraktor" }) {
  return (
    <SubNavTabs
      label="Lloji i payroll-it"
      tabs={[
        { key: "regular", label: "Punonjësit", href: "/pagat", active: mode === "regular" },
        { key: "kontraktor", label: "Kontraktorët", href: "/pagat/kontraktor", active: mode === "kontraktor" },
      ]}
    />
  );
}
