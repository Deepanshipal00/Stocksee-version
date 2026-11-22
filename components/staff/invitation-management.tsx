
"use client";

import { use, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { InvitationSummary, StaffReadResult } from "@/lib/staff/read";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type InvitationSummaryProps = {
  initialSummary: Promise<StaffReadResult<InvitationSummary>>;
  summaryResult: StaffReadResult<InvitationSummary> | null;
  summaryLoading: boolean;
  refreshSummary: () => Promise<void>;
};

export default function InvitationManagement({
  initialSummary,
  summaryResult,
  summaryLoading,
  refreshSummary,
}: InvitationSummaryProps) {
  const initial = use(initialSummary);
  const { data, error: summaryError } = summaryResult ?? initial;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function performAction(
    id: string,
    method: "POST" | "DELETE"
  ) {
    if (busyId) return;

    setBusyId(id);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch(
        `/api/private/staff/invitations/${encodeURIComponent(id)}`,
        {
          method,
          credentials: "same-origin",
        }
      );

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          result?.error ?? `Request failed (HTTP ${response.status})`
        );
      }

      setMessage(
        method === "DELETE"
          ? `Invitation status: ${result.status}`
          : result.message ?? `Current status: ${result.status}`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Action failed"
      );
    } finally {
      void refreshSummary();
      setBusyId(null);
      setConfirmId(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle>Employee Invitations</CardTitle>
        <Button
          variant="outline"
          size="sm"
          disabled={summaryLoading || !!busyId}
          onClick={() => {
            setError(null);
            void refreshSummary();
          }}
        >
          Refresh
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {data && (
          <p className="text-sm text-muted-foreground">
            {data.capacity.members} members ·{" "}
            {data.capacity.reserved} reserved ·{" "}
            {data.capacity.remaining} places available
            (maximum {data.capacity.maxUsers})
          </p>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {!summaryLoading && summaryError && (
          <p role="alert" className="text-sm text-destructive">
            {summaryError}
          </p>
        )}

        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}

        {summaryLoading ? (
          <p className="text-sm">Loading invitations...</p>
        ) : !data ? null : data.invitations.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No invitations found.
          </p>
        ) : (
          data.invitations.map((invitation) => {
            const unfinished = [
              "creating",
              "pending",
              "needs_review",
            ].includes(invitation.status);

            return (
              <div
                key={invitation.id}
                className="space-y-3 rounded-lg border p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {invitation.emailAddress}
                    </p>
                    <p className="text-sm capitalize text-muted-foreground">
                      {invitation.role}
                    </p>
                  </div>

                  <Badge variant="outline" className="capitalize">
                    {invitation.status.replaceAll("_", " ")}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2">
                  {unfinished && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!!busyId}
                      onClick={() =>
                        void performAction(invitation.id, "POST")
                      }
                    >
                      {busyId === invitation.id
                        ? "Checking..."
                        : "Check status"}
                    </Button>
                  )}

                  {invitation.status === "pending" && (
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={!!busyId}
                      onClick={() => setConfirmId(invitation.id)}
                    >
                      Revoke invitation
                    </Button>
                  )}
                </div>

                {invitation.status === "needs_review" && (
                  <p className="text-xs text-muted-foreground">
                    Reconciliation required. Do not resend or
                    delete until Clerk has been checked.
                  </p>
                )}
              </div>
            );
          })
        )}
      </CardContent>

      <AlertDialog
        open={confirmId !== null}
        onOpenChange={(open) => {
          if (!open && !busyId) setConfirmId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Revoke this invitation?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will invalidate the pending Clerk
              invitation. It will not delete an existing
              employee or their historical records.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busyId}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busyId}
              onClick={() => {
                if (confirmId) {
                  void performAction(confirmId, "DELETE");
                }
              }}
            >
              Confirm Revocation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
