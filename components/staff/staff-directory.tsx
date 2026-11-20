
"use client";

import { useEffect, useState } from "react";

import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from "@/components/ui/card";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";


import {
    Table,
    TableHeader,
    TableHead,
    TableBody,
    TableRow,
    TableCell,
} from "@/components/ui/table";

import StaffPermissionsPreview from
    "@/components/staff/staff-permissions-preview";



type Staff = {
    id: string;
    clerkUserId: string;
    role: "owner" | "operator" | "viewer";
    isActive: boolean;
};

export default function StaffDirectory() {
    const [staff, setStaff] = useState<Staff[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [refresh, setRefresh] = useState(0);

    const [selectedUserId, setSelectedUserId] =
  useState<string | null>(null);

    useEffect(() => {
        const controller = new AbortController();

        async function loadStaff() {
            setLoading(true);
            setError(null);

            try {
                const response = await fetch("/api/private/staff", {
                    cache: "no-store",
                    credentials: "same-origin",
                    signal: controller.signal,
                });

                if (!response.ok) {
                    throw new Error(
                        `Unable to load staff (HTTP ${response.status})`
                    );
                }

                const data: { staff: Staff[] } =
                    await response.json();

                if (!controller.signal.aborted) {
                    setStaff(data.staff);
                }
            } catch (err) {
                if (!controller.signal.aborted) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load staff"
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        loadStaff();

        return () => controller.abort();
    }, [refresh]);

    const activeCount = staff.filter(
        (employee) => employee.isActive
    ).length;

    return (
        <main className="mx-auto max-w-5xl space-y-6 p-6">
            <div className="flex items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold">
                        Staff Access
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Manage employees and their StockSee access.
                    </p>
                </div>

                <Button
                    variant="outline"
                    disabled={loading}
                    onClick={() => setRefresh((value) => value + 1)}
                >
                    Refresh
                </Button>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Employees</CardTitle>
                    <CardDescription>
                        {loading
                            ? "Loading employees..."
                            : `${staff.length} employees · ${activeCount} active`}
                    </CardDescription>
                </CardHeader>

                <CardContent>
                    {error ? (
                        <p role="alert" className="text-sm text-destructive">
                            {error}
                        </p>
                    ) : loading ? (
                        <p className="text-sm text-muted-foreground">
                            Loading staff records...
                        </p>
                    ) : staff.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                            No employees found.
                        </p>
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
                                                onClick={() => setSelectedUserId(employee.id)}
                                            >
                                                {employee.clerkUserId}
                                            </Button>
                                        </TableCell>

                                        <TableCell className="capitalize">
                                            {employee.role}
                                        </TableCell>

                                        <TableCell>
                                            <Badge
                                                variant={
                                                    employee.isActive
                                                        ? "secondary"
                                                        : "outline"
                                                }
                                            >
                                                {employee.isActive
                                                    ? "Active"
                                                    : "Inactive"}
                                            </Badge>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>

            {selectedUserId && (
                <StaffPermissionsPreview
                    key={selectedUserId}
                    userId={selectedUserId}
                    refreshKey={refresh}
                    onStaffChanged={() =>
                    setRefresh((value) => value + 1)}
                />
            )}
        </main>
    );
}
