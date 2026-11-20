
import { AccessError } from "@/lib/auth/require-access";

export function errorResponse(error: unknown): Response {
  if (error instanceof AccessError) {
    return Response.json(
      { error: error.message },
      { status: error.status }
    );
  }

  console.error("StockSee API error", error);

  return Response.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  return (
    origin !== null &&
    origin === new URL(request.url).origin
  );
}
