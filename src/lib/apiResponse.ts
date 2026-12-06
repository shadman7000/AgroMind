import { NextResponse } from "next/server";

export function privateJson(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function logApiFailure(operation: string, error: unknown) {
  const reason = error instanceof Error ? error.name : "Unknown error";
  console.error(`${operation} failed (${reason})`);
}
