import { NextResponse } from "next/server";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { requireApiAuth } from "@/lib/auth/guards";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected.", code: "ORIGIN_REJECTED" },
      { status: 403 }
    );
  }

  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "finance:reconcile",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  return NextResponse.json(
    {
      error: "Wallet deposits are retired. Customer payments are submitted and reviewed directly per order.",
      code: "WALLET_DEPOSITS_RETIRED",
    },
    { status: 410 }
  );
}
