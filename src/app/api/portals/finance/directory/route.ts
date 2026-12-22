import { removeFinanceDirectoryAccount } from "@/lib/admin/directory-removal";
import { NextResponse } from "next/server";
import { z } from "zod";

const roleSchema = z.enum(["CUSTOMER", "WORKER"]);

export async function DELETE(request: Request) {
  const body = await request.clone().json().catch(() => null);
  const parsed = z.object({ role: roleSchema }).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid directory role." }, { status: 400 });
  }
  return removeFinanceDirectoryAccount(request, parsed.data.role);
}
