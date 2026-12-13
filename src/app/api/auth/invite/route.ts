import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { PORTAL_CONFIG } from "@/lib/auth/constants";
import {
  redeemStaffInvitation,
  validateInvitationToken,
} from "@/lib/auth/invitations";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const adminClient = createSupabaseAdminClient();
  const result = await validateInvitationToken(adminClient, token);

  if (!result.ok) {
    return NextResponse.json(
      { valid: false, code: result.code, error: result.error },
      { status: 400 }
    );
  }

  const { invitation } = result;
  return NextResponse.json({
    valid: true,
    invitation: {
      fullName: invitation.full_name,
      email: invitation.email,
      assignedRole: invitation.assigned_role,
      department: invitation.department,
      jobTitle: invitation.job_title,
      workspaceDomainHint: invitation.workspace_domain_hint,
      expiresAt: invitation.expires_at,
    },
  });
}

const redeemSchema = z.object({
  token: z.string().min(16),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = redeemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid invitation token is required." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return NextResponse.json(
      { error: "Sign in with your invited Google or email account first." },
      { status: 401 }
    );
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const adminClient = createSupabaseAdminClient();

  const redemption = await redeemStaffInvitation(adminClient, {
    rawToken: parsed.data.token,
    userId: user.id,
    authenticatedEmail: user.email,
    emailVerified: Boolean(
      user.email_confirmed_at || user.app_metadata?.provider === "google"
    ),
    ipAddress,
    userAgent,
  });

  if (!redemption.ok) {
    return NextResponse.json(
      { error: redemption.error, code: redemption.code },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    assignedRole: redemption.assignedRole,
    redirectTo: PORTAL_CONFIG[redemption.portal].dashboardPath,
  });
}
