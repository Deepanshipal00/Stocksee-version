
import { Suspense } from "react";
import { redirect } from "next/navigation";

import { requireOwner } from "@/lib/auth/require-owner";
import { AccessError } from "@/lib/auth/require-access";
import { getInvitationSummary, getStaffDirectory, type StaffReadResult } from "@/lib/staff/read";

import StaffDirectory from "@/components/staff/staff-directory";

async function loadStaffSection<T>(
  read: () => Promise<T>,
  fallback: string
): Promise<StaffReadResult<T>> {
  try {
    return { data: await read() };
  } catch (error) {
    if (error instanceof AccessError) return { error: error.message };

    console.error(fallback);
    return { error: fallback };
  }
}

async function ProtectedStaffContent() {
  try {
    await requireOwner();
  } catch (error) {
    if (error instanceof AccessError) {
      if (error.status === 401) {
        redirect("/sign-in");
      }

      return (
        <main className="p-6">
          <h1 className="text-xl font-semibold">
            {error.status === 503
              ? "Access verification unavailable"
              : "Access denied"}
          </h1>

          <p className="mt-2 text-muted-foreground">
            {error.status === 503
              ? "Unable to verify access. Please retry later."
              : "Only authorized Owners can access Staff Management."}
          </p>
        </main>
      );
    }

    throw error;
  }

  const initialStaff = loadStaffSection(getStaffDirectory, "Unable to load staff");
  const initialSummary = loadStaffSection(getInvitationSummary, "Unable to load invitations");

  return <StaffDirectory initialStaff={initialStaff} initialSummary={initialSummary} />;
}

export default function StaffPage() {
  return (
    <Suspense fallback={<p className="p-6">Checking access...</p>}>
      <ProtectedStaffContent />
    </Suspense>
  );
}
