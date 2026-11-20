
import {
  requireModulePermission,
} from "@/lib/auth/permissions";

import {
  AccessError,
} from "@/lib/auth/require-access";

export async function GET() {
  // This endpoint is for local development only.
  if (process.env.NODE_ENV !== "development") {
    return new Response(null, { status: 404 });
  }

  try {
    await requireModulePermission("materials", "view");

    return Response.json(
      {
        module: "materials",
        action: "view",
        access: "granted",
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json(
        { error: error.message },
        { status: error.status }
      );
    }

    console.error("Permission test failed", error);

    return Response.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
