
"use client";

import { use, useState, type FormEvent } from "react";

import type { InvitationSummaryProps } from "@/components/staff/invitation-management";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const modules = [
  { key: "materials", label: "Materials" },
  { key: "purchases", label: "Purchases & Suppliers" },
  { key: "finished_goods", label: "Finished Goods" },
  { key: "sales_orders", label: "Sales Orders & Customers" },
  {
    key: "production_requirements",
    label: "Production Requirements",
  },
  {
    key: "production_schedule",
    label: "Production Schedule",
  },
  { key: "production_batches", label: "Production Batches" },
  {
    key: "production_completed",
    label: "Completed Production",
  },
] as const;

type Permission = {
  module: (typeof modules)[number]["key"];
  canView: boolean;
  canDetails: boolean;
  canManage: boolean;
};

type PermissionField =
  | "canView"
  | "canDetails"
  | "canManage";

type Role = "operator" | "viewer";

function emptyPermissions(): Permission[] {
  return modules.map((module) => ({
    module: module.key,
    canView: false,
    canDetails: false,
    canManage: false,
  }));
}

async function responseError(response: Response) {
  const body = await response.json().catch(() => null);

  return typeof body?.error === "string"
    ? body.error
    : `Request failed (HTTP ${response.status})`;
}

export default function InviteEmployeeDialog({
  initialSummary,
  summaryResult,
  summaryLoading,
  refreshSummary,
}: InvitationSummaryProps) {
  const initial = use(initialSummary);
  const { data: summary, error: summaryError } = summaryResult ?? initial;
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");

  const [permissions, setPermissions] =
    useState<Permission[]>(emptyPermissions);

  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function closeDialog(nextOpen: boolean) {
    if (submitting) return;

    setOpen(nextOpen);

    if (!nextOpen) {
      setEmail("");
      setRole("viewer");
      setPermissions(emptyPermissions());
      setError(null);
      setSuccess(null);
    }
  }

  function changeRole(nextRole: Role) {
    setRole(nextRole);
    setError(null);

    // A Viewer can never be granted Manage.
    if (nextRole === "viewer") {
      setPermissions((current) =>
        current.map((p) => ({
          ...p,
          canManage: false,
        }))
      );
    }
  }

  function updatePermission(
    module: Permission["module"],
    field: PermissionField,
    enabled: boolean
  ) {
    if (submitting || success) return;
    if (role === "viewer" && field === "canManage") return;

    setError(null);

    setPermissions((current) =>
      current.map((p) => {
        if (p.module !== module) return p;

        const next = { ...p };

        if (field === "canView") {
          next.canView = enabled;

          if (!enabled) {
            next.canDetails = false;
            next.canManage = false;
          }
        }

        if (field === "canDetails") {
          next.canDetails = enabled;

          if (enabled) {
            next.canView = true;
          } else {
            next.canManage = false;
          }
        }

        if (field === "canManage") {
          next.canManage = enabled;

          if (enabled) {
            next.canView = true;
            next.canDetails = true;
          }
        }

        return next;
      })
    );
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      submitting ||
      success ||
      summaryLoading ||
      !summary ||
      summary.capacity.remaining <= 0
    ) {
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch(
        "/api/private/staff/invitations",
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            emailAddress: email.trim().toLowerCase(),
            role,
            permissions,
          }),
        }
      );

      if (!response.ok) {
        throw new Error(await responseError(response));
      }

      const result = await response.json();

      if (
        response.status !== 201 ||
        result.success !== true
      ) {
        throw new Error("Invitation was not confirmed");
      }

      setSuccess(
        `Invitation sent to ${result.emailAddress}. ` +
        "Waiting for the employee to accept."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send invitation"
      );
    } finally {
      void refreshSummary();
      setSubmitting(false);
    }
  }

  const remaining = summary?.capacity.remaining ?? 0;

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        Invite Employee
      </Button>

      <Dialog open={open} onOpenChange={closeDialog}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Invite Employee</DialogTitle>
            <DialogDescription>
              Invite an employee to your manufacturer
              Organization and assign initial StockSee access.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={sendInvitation} className="space-y-5">
            <div className="rounded-lg border p-3 text-sm">
              {summaryLoading ? (
                <p>Checking Organization capacity...</p>
              ) : summaryError ? (
                <div className="space-y-2">
                  <p role="alert" className="text-destructive">
                    {summaryError}
                  </p>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void refreshSummary()}
                  >
                    Retry
                  </Button>
                </div>
              ) : summary ? (
                <div className="space-y-1">
                  <p className="font-medium">
                    Organization capacity
                  </p>

                  <p>
                    {summary.capacity.members} members ·{" "}
                    {summary.capacity.reserved} reserved ·{" "}
                    {summary.capacity.maxUsers} maximum
                  </p>

                  <p className="text-muted-foreground">
                    {remaining} available place(s)
                  </p>

                  {remaining === 0 && (
                    <p className="text-destructive">
                      No available places. Review current
                      members and pending invitations.
                    </p>
                  )}
                </div>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-email">
                Employee email
              </Label>

              <Input
                id="invite-email"
                type="email"
                placeholder="employee@example.com"
                value={email}
                required
                maxLength={254}
                disabled={submitting || !!success}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
              />
            </div>

            <div className="space-y-2">
              <Label>StockSee role</Label>

              <Select
                value={role}
                disabled={submitting || !!success}
                onValueChange={(value) => {
                  if (value === "operator" || value === "viewer") {
                    changeRole(value);
                  }
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>

                <SelectContent>
                  <SelectItem value="operator">
                    Operator
                  </SelectItem>
                  <SelectItem value="viewer">
                    Viewer
                  </SelectItem>
                </SelectContent>
              </Select>

              <p className="text-xs text-muted-foreground">
                Viewers cannot receive Manage permissions.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="font-medium">
                  Initial module permissions
                </h3>
                <p className="text-xs text-muted-foreground">
                  Manage includes Details and View.
                  All permissions start disabled.
                </p>
              </div>

              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Module</TableHead>
                      <TableHead>View</TableHead>
                      <TableHead>Details</TableHead>
                      <TableHead>Manage</TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {permissions.map((p) => {
                      const label =
                        modules.find((m) => m.key === p.module)
                          ?.label ?? p.module;

                      return (
                        <TableRow key={p.module}>
                          <TableCell className="font-medium">
                            {label}
                          </TableCell>

                          {(
                            [
                              ["canView", "View"],
                              ["canDetails", "Details"],
                              ["canManage", "Manage"],
                            ] as const
                          ).map(([field, action]) => (
                            <TableCell key={field}>
                              <Checkbox
                                aria-label={`${label} ${action}`}
                                checked={p[field]}
                                disabled={
                                  submitting ||
                                  !!success ||
                                  (role === "viewer" &&
                                    field === "canManage")
                                }
                                onCheckedChange={(checked) =>
                                  updatePermission(
                                    p.module,
                                    field,
                                    checked === true
                                  )
                                }
                              />
                            </TableCell>
                          ))}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>

            {summary?.invitations.some(
              (i) =>
                i.emailAddress.toLowerCase() ===
                  email.trim().toLowerCase() &&
                ["creating", "pending", "needs_review"]
                  .includes(i.status)
            ) && (
              <p className="text-sm text-muted-foreground">
                An unfinished invitation already exists
                for this email.
              </p>
            )}

            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}

            {success && (
              <p role="status" className="text-sm">
                {success}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => closeDialog(false)}
              >
                {success ? "Done" : "Cancel"}
              </Button>

              <Button
                type="submit"
                disabled={
                  submitting ||
                  !!success ||
                  summaryLoading ||
                  !summary ||
                  remaining <= 0 ||
                  !email.trim()
                }
              >
                {submitting
                  ? "Sending..."
                  : "Send Invitation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
