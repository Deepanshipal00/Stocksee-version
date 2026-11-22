"use client";

import { Suspense, use, useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import InviteEmployeeDialog from "@/components/staff/invite-employee-dialog";
import InvitationManagement from "@/components/staff/invitation-management";
import StaffPermissionsPreview from "@/components/staff/staff-permissions-preview";
import type { InvitationSummary, StaffDirectoryData, StaffReadResult } from "@/lib/staff/read";

type StaffDirectoryProps = {
  initialStaff: Promise<StaffReadResult<StaffDirectoryData>>;
  initialSummary: Promise<StaffReadResult<InvitationSummary>>;
};

function useStaffRefresh<T>(
  initial: Promise<StaffReadResult<T>>,
  url: string,
  errorMessage: string
) {
  const [state, setState] = useState<{
    initial: Promise<StaffReadResult<T>>;
    result: StaffReadResult<T> | null;
    loading: boolean;
  }>();
  const request = useRef<AbortController | null>(null);
  const current = state?.initial === initial ? state : undefined;

  useEffect(() => () => request.current?.abort(), [initial]);

  async function refresh() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ initial, result: current?.result ?? null, loading: true });

    let result: StaffReadResult<T>;
    try {
      const response = await fetch(url, {
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.error === "string"
          ? body.error
          : `${errorMessage} (HTTP ${response.status})`);
      }

      result = { data: await response.json() as T };
    } catch (error) {
      result = { error: error instanceof Error ? error.message : errorMessage };
    }

    if (!controller.signal.aborted) {
      setState({ initial, result, loading: false });
    }
  }

  return { result: current?.result ?? null, loading: current?.loading ?? false, refresh };
}

function StaffRecords({
  staff,
  error,
  loading,
  onSelect,
}: {
  staff?: StaffDirectoryData["staff"];
  error?: string;
  loading: boolean;
  onSelect: (id: string) => void;
}) {
  const activeCount = staff?.filter((employee) => employee.isActive).length ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Employees</CardTitle>
        <CardDescription>
          {loading
            ? "Loading employees..."
            : `${staff?.length ?? 0} employees · ${activeCount} active`}
        </CardDescription>
      </CardHeader>

      <CardContent>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading staff records...</p>
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        ) : !staff?.length ? (
          <p className="text-sm text-muted-foreground">No employees found.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {staff.map((employee) => (
                <TableRow key={employee.id}>
                  <TableCell>
                    <Button
                      variant="link"
                      className="h-auto p-0 text-left"
                      onClick={() => onSelect(employee.id)}
                    >
                      {employee.displayName?.trim() || employee.emailAddress || "Unnamed employee"}
                    </Button>
                  </TableCell>
                  <TableCell className="capitalize">{employee.role}</TableCell>
                  <TableCell>
                    <Badge variant={employee.isActive ? "secondary" : "outline"}>
                      {employee.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function InitialStaffRecords({
  initialStaff,
  result,
  loading,
  onSelect,
}: {
  initialStaff: StaffDirectoryProps["initialStaff"];
  result: StaffReadResult<StaffDirectoryData> | null;
  loading: boolean;
  onSelect: (id: string) => void;
}) {
  const initial = use(initialStaff);
  const { data, error } = result ?? initial;
  return <StaffRecords staff={data?.staff} error={error} loading={loading} onSelect={onSelect} />;
}

function StaffRefreshButton({
  initialStaff,
  loading,
  onRefresh,
}: {
  initialStaff: StaffDirectoryProps["initialStaff"];
  loading: boolean;
  onRefresh: () => void;
}) {
  use(initialStaff);
  return <Button variant="outline" disabled={loading} onClick={onRefresh}>Refresh</Button>;
}

export default function StaffDirectory({ initialStaff, initialSummary }: StaffDirectoryProps) {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [permissionsRefresh, setPermissionsRefresh] = useState(0);
  const staff = useStaffRefresh(initialStaff, "/api/private/staff", "Unable to load staff");
  const invitations = useStaffRefresh(
    initialSummary,
    "/api/private/staff/invitations/summary",
    "Unable to load invitations"
  );
  const summaryProps = {
    initialSummary,
    summaryResult: invitations.result,
    summaryLoading: invitations.loading,
    refreshSummary: invitations.refresh,
  };

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Staff Access</h1>
          <p className="text-sm text-muted-foreground">Manage employees and their StockSee access.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Suspense fallback={<Button disabled>Invite Employee</Button>}>
            <InviteEmployeeDialog {...summaryProps} />
          </Suspense>
          <Suspense fallback={<Button variant="outline" disabled>Refresh</Button>}>
            <StaffRefreshButton
              initialStaff={initialStaff}
              loading={staff.loading}
              onRefresh={() => {
                void staff.refresh();
                setPermissionsRefresh((value) => value + 1);
              }}
            />
          </Suspense>
        </div>
      </div>

      <Suspense fallback={<StaffRecords loading onSelect={setSelectedUserId} />}>
        <InitialStaffRecords
          initialStaff={initialStaff}
          result={staff.result}
          loading={staff.loading}
          onSelect={setSelectedUserId}
        />
      </Suspense>

      <Suspense fallback={(
        <Card>
          <CardHeader><CardTitle>Employee Invitations</CardTitle></CardHeader>
          <CardContent><p className="text-sm">Loading invitations...</p></CardContent>
        </Card>
      )}>
        <InvitationManagement {...summaryProps} />
      </Suspense>

      {selectedUserId && (
        <StaffPermissionsPreview
          key={selectedUserId}
          userId={selectedUserId}
          refreshKey={permissionsRefresh}
          onStaffChanged={() => void staff.refresh()}
        />
      )}
    </main>
  );
}
