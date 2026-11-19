import { db } from "@/db";
import { sql } from "drizzle-orm";

export async function GET() {
  try {
    await db.execute(sql`SELECT 1`);

    return Response.json({
      database: "connected",
    });
  } catch {
    return Response.json(
      { database: "unavailable" },
      { status: 503 }
    );
  }
}