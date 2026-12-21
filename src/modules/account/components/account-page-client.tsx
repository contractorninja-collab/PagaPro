"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { CompanyMembershipRole } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/konfigurime/settings-card";
import { formatSqDateTime } from "@/modules/employees/components/employees-labels";
import { changePasswordAction } from "@/modules/auth/actions/auth-actions";
import {
  signOutOtherDevicesAction,
  updateDisplayNameAction,
} from "@/modules/account/actions/account-actions";
import type { AccountOverview } from "@/modules/account/services/account-service";
import { AvatarEditor } from "@/modules/account/components/avatar-editor";

const ROLE_LABELS: Record<CompanyMembershipRole, string> = {
  OWNER: "Pronar",
  ADMIN: "Administrator",
  HR_MANAGER: "Menaxher i BNJ",
  ACCOUNTANT: "Kontabilist",
  READ_ONLY: "Vetëm lexim",
};

/** Phones get 40px controls and 16px text, so iOS does not zoom into the field. */
const FIELD = "max-sm:h-10 max-sm:text-[16px]";
const ACTION = "max-sm:h-10 max-sm:px-3.5 max-sm:text-[14px]";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="w-40 shrink-0 text-[12px] text-ink-500">{label}</dt>
      <dd className="min-w-0 text-[13px] text-ink-900 max-sm:text-[14px]">{children}</dd>
    </div>
  );
}

function AccountCard({ overview }: { overview: AccountOverview }) {
  const router = useRouter();
  const [name, setName] = useState(overview.displayName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = name.trim() !== (overview.displayName ?? "");

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updateDisplayNameAction({ displayName: name });
      if (!res.ok) {
        setError(res.fieldErrors?.displayName ?? res.error);
        return;
      }
      toast.success("Emri u ruajt.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Llogaria</CardTitle>
        <CardDescription>Fotografia dhe emri juaj. Emri shfaqet në dokumente si personi që i përgatit ose i miraton.</CardDescription>
      </CardHeader>
      <CardContent className="border-b border-line-soft">
        <AvatarEditor url={overview.avatarUrl} label={overview.displayName ?? overview.email} />
      </CardContent>
      <form onSubmit={save} noValidate>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Emri dhe mbiemri</Label>
            <Input
              id="profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              maxLength={80}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "profile-name-error" : undefined}
              className={`max-w-sm ${FIELD}`}
            />
            {error ? (
              <p id="profile-name-error" role="alert" className="text-[12px] font-medium text-tone-danger-fg">
                {error}
              </p>
            ) : null}
          </div>

          <dl className="divide-y divide-line-soft border-t border-line-soft">
            <Row label="Email-i">
              <span className="break-all">{overview.email}</span>
              <span className="block text-[12px] text-ink-500">
                Email-i është identiteti juaj i hyrjes. Për ta ndryshuar, kontaktoni mbështetjen e PagaPRO.
              </span>
            </Row>
            <Row label="Hyrja e fundit">{formatSqDateTime(overview.lastLoginIso)}</Row>
            <Row label={overview.memberships.length > 1 ? "Kompanitë dhe roli" : "Kompania dhe roli"}>
              <ul className="space-y-1">
                {overview.memberships.map((m) => (
                  <li key={m.companyId}>
                    <span className="font-medium">{m.companyName}</span>
                    <span className="text-ink-500"> · {ROLE_LABELS[m.role]}</span>
                    {m.isActiveCompany && overview.memberships.length > 1 ? (
                      <span className="ml-1.5 text-[11.5px] font-medium text-brand-blue">aktive tani</span>
                    ) : null}
                  </li>
                ))}
              </ul>
              <span className="block text-[12px] text-ink-500">
                Rolet caktohen nga pronari i kompanisë ose nga PagaPRO.
              </span>
            </Row>
          </dl>
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={!dirty || pending} className={ACTION}>
            {pending ? "Duke ruajtur…" : "Ruaj emrin"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function SecurityCard({ otherSessions }: { otherSessions: number }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savingPassword, startPassword] = useTransition();
  const [signingOut, startSignOut] = useTransition();
  const filled = current.length > 0 && next.length > 0 && confirm.length > 0;

  function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startPassword(async () => {
      const res = await changePasswordAction({ currentPassword: current, newPassword: next, confirmPassword: confirm });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // The action already ended every other session and opened a fresh one here.
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Fjalëkalimi u ndryshua. U nxorët nga pajisjet e tjera.");
      router.refresh();
    });
  }

  function signOutOthers() {
    startSignOut(async () => {
      const res = await signOutOtherDevicesAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const ended = res.data?.ended ?? 0;
      toast.success(ended === 0 ? "Nuk kishte pajisje të tjera." : `U nxorët nga ${ended} pajisje.`);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Siguria</CardTitle>
        <CardDescription>Fjalëkalimi dhe pajisjet ku jeni të kyçur.</CardDescription>
      </CardHeader>
      <form onSubmit={changePassword} noValidate>
        <CardContent className="grid gap-3 sm:max-w-sm">
          <div className="space-y-1.5">
            <Label htmlFor="pw-current">Fjalëkalimi aktual</Label>
            <Input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className={FIELD}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw-new">Fjalëkalimi i ri</Label>
            <Input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              aria-describedby="pw-new-hint"
              className={FIELD}
            />
            <p id="pw-new-hint" className="text-[12px] text-ink-500">
              Të paktën 10 karaktere.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw-confirm">Përsërit fjalëkalimin e ri</Label>
            <Input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={FIELD}
            />
          </div>
          {error ? (
            <p role="alert" className="text-[12px] font-medium text-tone-danger-fg">
              {error}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="justify-between gap-3">
          <p className="text-[12px] text-ink-500">Pas ndryshimit, pajisjet e tjera nxirren automatikisht.</p>
          <Button type="submit" disabled={!filled || savingPassword} className={`shrink-0 ${ACTION}`}>
            {savingPassword ? "Duke ruajtur…" : "Ndrysho fjalëkalimin"}
          </Button>
        </CardFooter>
      </form>

      <div className="flex flex-col gap-2 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink-900 max-sm:text-[14px]">Pajisjet e tjera</p>
          <p className="text-[12px] text-ink-500">
            {otherSessions === 0
              ? "Jeni të kyçur vetëm në këtë pajisje."
              : `Jeni të kyçur edhe në ${otherSessions} ${otherSessions === 1 ? "pajisje tjetër" : "pajisje të tjera"}.`}
          </p>
        </div>
        <Button
          type="button"
          variant="destructiveOutline"
          disabled={otherSessions === 0 || signingOut}
          onClick={signOutOthers}
          className={`shrink-0 ${ACTION}`}
        >
          {signingOut ? "Duke dalë…" : "Dil nga pajisjet e tjera"}
        </Button>
      </div>
    </Card>
  );
}

export function AccountPageClient({ overview }: { overview: AccountOverview }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <AccountCard overview={overview} />
      <SecurityCard otherSessions={overview.otherSessions} />
    </div>
  );
}
