
"use client";

import { useEffect, useState } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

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

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Permission = {
  module: string;
  canView: boolean;
  canDetails: boolean;
  canManage: boolean;
};

type PermissionField =
  | "canView"
  | "canDetails"
  | "canManage";

type EmployeeResponse = {
  employee: {
    id: string;
    role: "owner" | "operator" | "viewer";
    isActive: boolean;
  };
  permissions: Permission[];
};

type Props = {
  userId: string;
  refreshKey: number;
  onStaffChanged?: () => void;
};

type Feedback = {
  type: "success" | "error" | "warning";
  text: string;
};

const moduleLabels: Record<string, string> = {
  materials: "Materials",
  purchases: "Purchases & Suppliers",
  finished_goods: "Finished Goods",
  sales_orders: "Sales Orders & Customers",
  production_requirements: "Production Requirements",
  production_schedule: "Production Schedule",
  production_batches: "Production Batches",
  production_completed: "Completed Production",
};

// Safely read API error messages.
async function getApiError(response: Response) {
  const body = await response.json().catch(() => null);

  if (body && typeof body.error === "string") {
    return body.error;
  }

  return `Request failed (HTTP ${response.status})`;
}

// Fetch the latest stored employee permissions.
async function fetchEmployee(
  userId: string,
  signal?: AbortSignal
): Promise<EmployeeResponse> {
  const response = await fetch(
    `/api/private/staff/${encodeURIComponent(userId)}/permissions`,
    {
      credentials: "same-origin",
      cache: "no-store",
      signal,
    }
  );

  if (!response.ok) {
    throw new Error(await getApiError(response));
  }

  return response.json();
}

export default function StaffPermissionsPreview({
  userId,
  refreshKey,
  onStaffChanged,
}: Props) {
  const [data, setData] =
    useState<EmployeeResponse | null>(null);

  const [draftPermissions, setDraftPermissions] =
    useState<Permission[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] =
    useState<"save" | "status" | null>(null);

  const [feedback, setFeedback] =
    useState<Feedback | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);

  // Load permissions when selecting or refreshing an employee.
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      setData(null);
      setDraftPermissions([]);

      try {
        const result = await fetchEmployee(
          userId,
          controller.signal
        );

        if (!controller.signal.aborted) {
          setData(result);
          setDraftPermissions(
            result.permissions.map((p) => ({ ...p }))
          );
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load employee"
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [userId, refreshKey]);

  const isOwner = data?.employee.role === "owner";

  const canEdit =
    !!data &&
    data.employee.isActive &&
    !isOwner;

  const hasChanges =
    !!data &&
    JSON.stringify(draftPermissions) !==
      JSON.stringify(data.permissions);

  // Update checkboxes with dependency rules.
  function updatePermission(
    module: string,
    field: PermissionField,
    enabled: boolean
  ) {
    if (!canEdit || busy) return;

    setFeedback(null);

    setDraftPermissions((previous) =>
      previous.map((permission) => {
        if (permission.module !== module) {
          return permission;
        }

        const updated = { ...permission };

        if (field === "canView") {
          updated.canView = enabled;

          if (!enabled) {
            updated.canDetails = false;
            updated.canManage = false;
          }
        }

        if (field === "canDetails") {
          updated.canDetails = enabled;

          if (enabled) {
            updated.canView = true;
          } else {
            updated.canManage = false;
          }
        }

        if (field === "canManage") {
          updated.canManage = enabled;

          if (enabled) {
            updated.canView = true;
            updated.canDetails = true;
          }
        }

        return updated;
      })
    );
  }

  function resetChanges() {
    if (!data || busy) return;

    setDraftPermissions(
      data.permissions.map((p) => ({ ...p }))
    );

    setFeedback(null);
  }

  // STEP 4.4 — Save permissions to Neon through the API.
  async function savePermissions() {
    if (!data || !canEdit || !hasChanges || busy) return;

    setBusy("save");
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/private/staff/${encodeURIComponent(userId)}/permissions`,
        {
          method: "PUT",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            permissions: draftPermissions.map((p) => ({
              module: p.module,
              canView: p.canView,
              canDetails: p.canDetails,
              canManage: p.canManage,
            })),
          }),
        }
      );

      if (!response.ok) {
        throw new Error(await getApiError(response));
      }

      const result = await response.json();

      if (result.success !== true) {
        throw new Error("Save was not confirmed");
      }

      // The server confirmed the transaction.
      setData({
        ...data,
        permissions: draftPermissions.map((p) => ({ ...p })),
      });

      setFeedback({
        type: "success",
        text: "Permissions saved successfully.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Unable to save permissions",
      });
    } finally {
      setBusy(null);
    }
  }

  // STEP 4.5 — Change employee active/inactive status.
  async function changeStatus(nextActive: boolean) {
    if (!data || isOwner || busy || hasChanges) return;

    setBusy("status");
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/private/staff/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isActive: nextActive,
          }),
        }
      );

      if (!response.ok) {
        throw new Error(await getApiError(response));
      }

      const result = await response.json();

      if (result.success !== true) {
        throw new Error("Status change was not confirmed");
      }

      // Reload the selected employee from the server.
      let reloaded = false;

      try {
        const latest = await fetchEmployee(userId);

        setData(latest);
        setDraftPermissions(
          latest.permissions.map((p) => ({ ...p }))
        );

        reloaded = true;
      } catch {
        // Status was saved, but the latest record
        // could not be retrieved.
      }

      // Refresh the parent employee directory.
      onStaffChanged?.();

      setFeedback(
        reloaded
          ? {
              type: "success",
              text:
                result.status === "unchanged"
                  ? "Employee already has this status."
                  : nextActive
                    ? "Employee activated successfully."
                    : "Employee deactivated successfully.",
            }
          : {
              type: "warning",
              text:
                "Status was updated, but refresh failed. " +
                "Reload the page to verify the latest status.",
            }
      );
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Unable to change employee status",
      });
    } finally {
      setBusy(null);
    }
  }

  function renderCheckbox(
    permission: Permission,
    field: PermissionField,
    label: string
  ) {
    return (
      <Checkbox
        aria-label={`${
          moduleLabels[permission.module] ?? permission.module
        } ${label}`}
        checked={Boolean(isOwner || permission[field])}
        disabled={!canEdit || busy !== null}
        onCheckedChange={(checked) =>
          updatePermission(
            permission.module,
            field,
            checked === true
          )
        }
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Employee Permissions</CardTitle>
        <CardDescription>
          Manage module permissions and employee status.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {loading ? (
          <p>Loading employee permissions...</p>
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : data ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Badge variant="secondary">
                {data.employee.role}
              </Badge>

              <Badge
                variant={
                  data.employee.isActive
                    ? "secondary"
                    : "outline"
                }
              >
                {data.employee.isActive
                  ? "Active"
                  : "Inactive"}
              </Badge>
            </div>

            {isOwner && (
              <p className="text-sm text-muted-foreground">
                Owners inherit all base module permissions.
                Their access cannot be edited here.
              </p>
            )}

            {!data.employee.isActive && (
              <p className="text-sm text-muted-foreground">
                This employee is inactive. Their stored
                permissions cannot be edited until activation.
              </p>
            )}

            <div className="overflow-x-auto">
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
                  {draftPermissions.map((permission) => (
                    <TableRow key={permission.module}>
                      <TableCell className="font-medium">
                        {moduleLabels[permission.module] ??
                          permission.module}
                      </TableCell>

                      <TableCell>
                        {renderCheckbox(
                          permission,
                          "canView",
                          "View"
                        )}
                      </TableCell>

                      <TableCell>
                        {renderCheckbox(
                          permission,
                          "canDetails",
                          "Details"
                        )}
                      </TableCell>

                      <TableCell>
                        {renderCheckbox(
                          permission,
                          "canManage",
                          "Manage"
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="flex items-center justify-between gap-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                {hasChanges
                  ? "Unsaved changes"
                  : "No unsaved changes"}
              </p>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={
                    !canEdit || !hasChanges || busy !== null
                  }
                  onClick={resetChanges}
                >
                  Reset
                </Button>

                <Button
                  disabled={
                    !canEdit || !hasChanges || busy !== null
                  }
                  onClick={() => void savePermissions()}
                >
                  {busy === "save"
                    ? "Saving..."
                    : "Save Permissions"}
                </Button>
              </div>
            </div>

            {feedback && (
              <p
                role="status"
                className={`text-sm ${
                  feedback.type === "error"
                    ? "text-destructive"
                    : "text-muted-foreground"
                }`}
              >
                {feedback.text}
              </p>
            )}

            {!isOwner && (
              <div className="space-y-3 border-t pt-5">
                <h3 className="font-semibold">
                  Employee Status
                </h3>

                <p className="text-sm text-muted-foreground">
                  {data.employee.isActive
                    ? "Deactivation blocks this employee's StockSee access."
                    : "Activation restores access according to their stored permissions and Clerk membership."}
                </p>

                {hasChanges && (
                  <p className="text-sm text-muted-foreground">
                    Save or reset permission changes before
                    changing employee status.
                  </p>
                )}

                <Button
                  variant={
                    data.employee.isActive
                      ? "destructive"
                      : "outline"
                  }
                  disabled={busy !== null || hasChanges}
                  onClick={() => setConfirmOpen(true)}
                >
                  {busy === "status"
                    ? "Updating..."
                    : data.employee.isActive
                      ? "Deactivate Employee"
                      : "Activate Employee"}
                </Button>

                <AlertDialog
                  open={confirmOpen}
                  onOpenChange={setConfirmOpen}
                >
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        {data.employee.isActive
                          ? "Deactivate this employee?"
                          : "Activate this employee?"}
                      </AlertDialogTitle>

                      <AlertDialogDescription>
                        {data.employee.isActive
                          ? "The employee will lose StockSee access. Their records and permissions will be preserved."
                          : "The employee will regain StockSee access if their Clerk Organization membership is valid. Review their stored permissions before continuing."}
                      </AlertDialogDescription>
                    </AlertDialogHeader>

                    <AlertDialogFooter>
                      <AlertDialogCancel>
                        Cancel
                      </AlertDialogCancel>

                      <AlertDialogAction
                        onClick={() => {
                          setConfirmOpen(false);
                          void changeStatus(
                            !data.employee.isActive
                          );
                        }}
                      >
                        {data.employee.isActive
                          ? "Confirm Deactivation"
                          : "Confirm Activation"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
