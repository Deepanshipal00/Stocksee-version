import { connection } from "next/server";

import { errorResponse } from "@/lib/api/error-response";
import { requireOwner } from "@/lib/auth/require-owner";
import { getStaffDirectory } from "@/lib/staff/read";

export async function GET() {
  await connection();

  try {
    await requireOwner();
    return Response.json(await getStaffDirectory(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
