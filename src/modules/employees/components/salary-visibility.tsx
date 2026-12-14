"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/patterns/money";
import { maskAmount } from "@/modules/employees/components/mask-amount";

/**
 * A screen mask for pay figures, for when someone is standing behind you.
 *
 * This is deliberately *only* a mask: the amounts are still in the page payload
 * and anyone at the keyboard can switch them back on. It defeats a passer-by
 * reading over a shoulder, which is the whole threat it is meant to address —
 * it is not access control. Restricting who may see pay at all is a role
 * question, not a rendering one.
 *
 * The choice is remembered per browser so it survives navigation, and it covers
 * every surface that prints a salary at once. Masking the list but leaving the
 * profile open would be worse than not masking at all.
 */

const STORAGE_KEY = "pp_hide_salaries";

interface SalaryVisibility {
  hidden: boolean;
  toggle: () => void;
}

const SalaryVisibilityContext = createContext<SalaryVisibility>({
  hidden: false,
  toggle: () => {},
});

export function SalaryVisibilityProvider({ children }: { children: React.ReactNode }) {
  // Starts visible on the server so markup matches; the stored choice is
  // applied on mount.
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(window.localStorage.getItem(STORAGE_KEY) === "1");
  }, []);

  const toggle = useCallback(() => {
    setHidden((prev) => {
      const next = !prev;
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }, []);

  const value = useMemo(() => ({ hidden, toggle }), [hidden, toggle]);

  return (
    <SalaryVisibilityContext.Provider value={value}>{children}</SalaryVisibilityContext.Provider>
  );
}

export function useSalaryVisibility(): SalaryVisibility {
  return useContext(SalaryVisibilityContext);
}

/**
 * Renders a money figure, or a mask of the same width so the column does not
 * jump when it is toggled.
 */
export function MaskedAmount({ value }: { value: string }) {
  const { hidden } = useSalaryVisibility();
  // Visible amounts get the ledger treatment — cents and € step back so the
  // integer carries the figure. One place, so every money render matches.
  if (!hidden) return <Money value={value} />;
  return (
    <span aria-label="Shuma e fshehur" title="Shumat janë të fshehura">
      {maskAmount(value, true)}
    </span>
  );
}

export function SalaryVisibilityToggle({ iconOnly = false }: { iconOnly?: boolean } = {}) {
  const { hidden, toggle } = useSalaryVisibility();
  if (iconOnly) {
    // Phone header: a 40px touch target, the label read out but not drawn.
    return (
      <Button
        type="button"
        variant="ghost"
        className="h-10 w-10 p-0 [&_svg]:h-5 [&_svg]:w-5"
        onClick={toggle}
        aria-pressed={hidden}
        aria-label={hidden ? "Shfaq pagat" : "Fshih pagat"}
      >
        {hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={toggle}
      aria-pressed={hidden}
      title={hidden ? "Shfaq pagat" : "Fshih pagat nga ekrani"}
    >
      {hidden ? (
        <Eye aria-hidden />
      ) : (
        <EyeOff aria-hidden />
      )}
      {hidden ? "Shfaq pagat" : "Fshih pagat"}
    </Button>
  );
}
