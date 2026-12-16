import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

export function apiErrorResponse(
  error: unknown,
  context: string,
  status = 500,
  code = "INTERNAL_ERROR"
) {
  const requestId = randomUUID();
  console.error(`[${context}] requestId=${requestId}`, error);
  const response = NextResponse.json(
    { error: "The request could not be completed.", code },
    { status }
  );
  response.headers.set("x-request-id", requestId);
  return response;
}
