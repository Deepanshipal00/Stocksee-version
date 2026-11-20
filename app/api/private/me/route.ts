import {
  requireStockSeeAccess,
  AccessError,
} from "@/lib/auth/require-access";

export async function GET() {
  try {
    const user = await requireStockSeeAccess();

    return Response.json(
      {
        id: user.userId,
        role: user.role,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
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

    console.error("StockSee authorization error", error);

    return Response.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}