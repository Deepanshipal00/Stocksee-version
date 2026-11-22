import { createRequire } from "node:module";
import type { User } from "@clerk/nextjs/server";
import nextEnv from "@next/env";
import { Client } from "pg";

const requireFromScript = createRequire(import.meta.url);
const missingName = "(display_name IS NULL OR display_name !~ '[^[:space:]]')";
const missingEmail = "(email_address IS NULL OR email_address !~ '[^[:space:]]')";

type Candidate = {
  id: string;
  clerk_user_id: string;
  missing_display_name: boolean;
  missing_email_address: boolean;
};

function resolveProfile(user: User) {
  const verifiedPrimaryEmail =
    user.primaryEmailAddress?.verification?.status === "verified"
      ? user.primaryEmailAddress.emailAddress.trim()
      : "";
  const verifiedEmail = verifiedPrimaryEmail || user.emailAddresses.find(
    (email) => email.verification?.status === "verified" && email.emailAddress.trim()
  )?.emailAddress.trim();
  const fullName = [user.firstName?.trim(), user.lastName?.trim()]
    .filter(Boolean)
    .join(" ");

  return {
    displayName: user.username?.trim() || fullName || verifiedPrimaryEmail || null,
    emailAddress: verifiedEmail?.toLowerCase() || null,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.length === 1 && args[0] === "--apply";
  if (args.length > 0 && !apply) {
    console.error("Usage: node scripts/backfill-staff-profiles.ts [--apply]");
    process.exitCode = 1;
    return;
  }

  nextEnv.loadEnvConfig(process.cwd(), false, {
    info() {},
    error() { console.error("Unable to load a project environment file."); },
  });
  if (!process.env.DATABASE_URL || !process.env.CLERK_SECRET_KEY) {
    console.error("DATABASE_URL and CLERK_SECRET_KEY must be configured.");
    process.exitCode = 1;
    return;
  }

  process.env.NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED = "1";
  // The Clerk Next.js SDK's CommonJS entry works outside a request in Node.
  const { clerkClient } = requireFromScript("@clerk/nextjs/server") as
    typeof import("@clerk/nextjs/server");
  const clerk = await clerkClient();
  const db = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10_000,
  });

  const skipped = { clerkNotFound: 0, clerkInaccessible: 0, noEligibleData: 0, noLongerEligible: 0 };
  const failed = { clerkLookup: 0, clerkIdentityMismatch: 0, databaseUpdate: 0 };
  let wouldUpdate = 0;
  let updated = 0;

  db.on("error", () => {
    console.error("Neon connection interrupted.");
    process.exitCode = 1;
  });

  try {
    await db.connect();
    const { rows } = await db.query<Candidate>(`
      SELECT id, clerk_user_id,
             ${missingName} AS missing_display_name,
             ${missingEmail} AS missing_email_address
      FROM users
      WHERE ${missingName} OR ${missingEmail}
    `);

    for (const row of rows) {
      let clerkUser: User;
      try {
        clerkUser = await clerk.users.getUser(row.clerk_user_id);
      } catch (error) {
        const status = error instanceof Object && "status" in error ? error.status : undefined;
        if (status === 404) {
          skipped.clerkNotFound++;
        } else if (status === 401 || status === 403) {
          skipped.clerkInaccessible++;
          if (status === 401) process.exitCode = 1;
        } else {
          failed.clerkLookup++;
        }
        continue;
      }

      if (clerkUser.id !== row.clerk_user_id) {
        failed.clerkIdentityMismatch++;
        continue;
      }

      const profile = resolveProfile(clerkUser);
      const displayName = row.missing_display_name ? profile.displayName : null;
      const emailAddress = row.missing_email_address ? profile.emailAddress : null;
      if (!displayName && !emailAddress) {
        skipped.noEligibleData++;
        continue;
      }

      if (!apply) {
        wouldUpdate++;
        continue;
      }

      try {
        // Recheck both fields so a concurrent profile edit wins over the backfill.
        const result = await db.query(
          `UPDATE users
           SET display_name = CASE WHEN $3::text IS NOT NULL AND ${missingName}
                                   THEN $3::text ELSE display_name END,
               email_address = CASE WHEN $4::text IS NOT NULL AND ${missingEmail}
                                   THEN $4::text ELSE email_address END
           WHERE id = $1 AND clerk_user_id = $2
             AND (($3::text IS NOT NULL AND ${missingName})
                  OR ($4::text IS NOT NULL AND ${missingEmail}))`,
          [row.id, row.clerk_user_id, displayName, emailAddress]
        );

        if (result.rowCount === 1) {
          updated++;
        } else {
          skipped.noLongerEligible++;
        }
      } catch {
        failed.databaseUpdate++;
      }
    }

    const failedCount = Object.values(failed).reduce((total, count) => total + count, 0);
    console.log(JSON.stringify({
      mode: apply ? "apply" : "dry-run",
      examined: rows.length,
      updated,
      ...(apply ? {} : { wouldUpdate }),
      skipped: Object.values(skipped).reduce((total, count) => total + count, 0),
      failed: failedCount,
      skippedReasons: skipped,
      failureReasons: failed,
    }, null, 2));
    if (failedCount > 0) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

main().catch(() => {
  console.error("Backfill could not complete. Check the project configuration and Neon connectivity.");
  process.exitCode = 1;
});
