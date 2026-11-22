
import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import {
  AccessError,
  requireStockSeeAccess,
} from "@/lib/auth/require-access";

async function DashboardContent() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  let employee;

  try {
    employee = await requireStockSeeAccess();
  } catch (error) {
    if (!(error instanceof AccessError)) {
      throw error;
    }

    return (
      <main className="mx-auto max-w-4xl p-6">
        <h1 className="text-2xl font-semibold">
          Company access unavailable
        </h1>

        <p className="mt-3 text-muted-foreground">
          Your StockSee access could not be verified.
          Check your active Clerk Organization or
          complete employee onboarding.
        </p>

        <Link href="/onboarding" className="mt-4 inline-block underline">
          Open onboarding
        </Link>
      </main>
    );
  }

  const isOwner = employee.role === "owner";

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-3xl font-semibold">
          StockSee Dashboard
        </h1>

        <p className="mt-2 text-muted-foreground">
          Welcome to StockSee.
        </p>

        <p className="mt-1 text-sm capitalize">
          Your role: {employee.role}
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border p-5">
          <h2 className="font-semibold">Raw Materials</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Manufacturing module coming soon.
          </p>
        </div>

        <div className="rounded-xl border p-5">
          <h2 className="font-semibold">Production</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Manufacturing module coming soon.
          </p>
        </div>

        <div className="rounded-xl border p-5">
          <h2 className="font-semibold">Purchases</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Manufacturing module coming soon.
          </p>
        </div>

        {isOwner && (
          <div className="rounded-xl border p-5">
            <h2 className="font-semibold">Staff Management</h2>

            <p className="my-3 text-sm text-muted-foreground">
              Manage employees, invitations and permissions.
            </p>

            <Link
              href="/staff"
              className="font-medium underline"
            >
              Open Staff Access
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading dashboard...</p>}>
      <DashboardContent />
    </Suspense>
  );
}
