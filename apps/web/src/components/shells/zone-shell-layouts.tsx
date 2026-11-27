"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { ReactNode } from "react";

import { AdminShell, HqShell, MemberShell } from "@/components/shells/shells";
import { buttonClasses } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/form";
import { logoutAction } from "@/lib/auth-actions";

function AccountControls({ email, settingsHref }: { email: string; settingsHref?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-text-muted">{email}</span>
      {settingsHref ? (
        <Link href={settingsHref} className={buttonClasses("ghost", "sm")}>
          Settings
        </Link>
      ) : null}
      <form action={logoutAction}>
        <SubmitButton variant="secondary" size="sm">
          Sign out
        </SubmitButton>
      </form>
    </div>
  );
}

export function MemberShellLayout({
  viewerEmail,
  children,
}: {
  viewerEmail: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  return (
    <MemberShell
      pathname={pathname}
      account={<AccountControls email={viewerEmail} settingsHref="/app/me/settings" />}
    >
      {children}
    </MemberShell>
  );
}

export function AdminShellLayout({
  viewerEmail,
  campusName,
  children,
}: {
  viewerEmail: string;
  campusName: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  return (
    <AdminShell
      pathname={pathname}
      campusName={campusName}
      account={<AccountControls email={viewerEmail} />}
    >
      {children}
    </AdminShell>
  );
}

export function HqShellLayout({
  viewerEmail,
  children,
}: {
  viewerEmail: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  return (
    <HqShell pathname={pathname} account={<AccountControls email={viewerEmail} />}>
      {children}
    </HqShell>
  );
}
