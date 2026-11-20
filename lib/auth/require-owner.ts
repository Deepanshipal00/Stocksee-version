
import "server-only";

import {
  requireStockSeeAccess,
  AccessError,
} from "@/lib/auth/require-access";

export async function requireOwner() {
  const user = await requireStockSeeAccess();

  if (user.role !== "owner") {
    throw new AccessError(
      403,
      "Only StockSee Owners can manage staff"
    );
  }

  return user;
}
