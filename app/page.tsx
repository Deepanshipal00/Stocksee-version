import { Show } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6">
      <h1 className="text-4xl font-semibold">StockSee</h1>
      <p className="text-muted-foreground">Production workspace</p>

      <Suspense>
        <Show when="signed-in" fallback={<Link href="/sign-in">Sign in</Link>}>
          <Link href="/dashboard">Open Dashboard</Link>
        </Show>
      </Suspense>
    </main>
  );
}
