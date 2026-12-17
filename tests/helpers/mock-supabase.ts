import type { AuthContext, AppRole, AalLevel } from "@/lib/types/auth";
import { ROLE_PERMISSIONS_MATRIX, isStaffRole } from "@/lib/auth/constants";

type Row = Record<string, unknown>;

export class InMemorySupabaseMock {
  queryErrors: Record<string, { message: string }> = {};
  tables: Record<string, Row[]> = {
    profiles: [],
    user_roles: [],
    employee_profiles: [],
    customer_profiles: [],
    staff_invitations: [],
    mfa_security_events: [],
    mfa_recovery_codes: [],
    finance_passkeys: [],
    finance_passkey_challenges: [],
    login_events: [],
    active_sessions: [],
    audit_logs: [],
    security_alerts: [],
    account_recovery_requests: [],
    products: [],
    orders: [],
    invoices: [],
    financial_transactions: [],
    hr_payroll_records: [],
    worker_projects: [],
    worker_deliverables: [],
  };

  deletedFactors: Array<{ id: string; userId: string }> = [];
  signedOutUsers: string[] = [];
  existingFactorsByUser = new Map<string, Array<{ id: string }>>();

  auth = {
    admin: {
      signOut: async (userId: string) => {
        this.signedOutUsers.push(userId);
        return { error: null };
      },
      mfa: {
        listFactors: async ({ userId }: { userId: string }) => ({
          data: { factors: this.existingFactorsByUser.get(userId) ?? [] },
          error: null,
        }),
        deleteFactor: async ({
          id,
          userId,
        }: {
          id: string;
          userId: string;
        }) => {
          this.deletedFactors.push({ id, userId });
          const current = this.existingFactorsByUser.get(userId) ?? [];
          this.existingFactorsByUser.set(
            userId,
            current.filter((f) => f.id !== id)
          );
          return { error: null };
        },
      },
    },
  };

  from(table: string) {
    if (!this.tables[table]) {
      this.tables[table] = [];
    }
    return new InMemoryQueryBuilder(
      this.tables[table],
      () => this.queryErrors[table] ?? null
    );
  }
}

class InMemoryQueryBuilder {
  private rows: Row[];
  private filters: Array<(row: Row) => boolean> = [];
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private conflictKey = "id";

  constructor(
    rows: Row[],
    private readonly getQueryError: () => { message: string } | null
  ) {
    this.rows = rows;
  }

  select() {
    if (this.op === "select") {
      return this;
    }
    return this;
  }

  insert(payload: Row | Row[]) {
    this.op = "insert";
    this.payload = payload;
    return this;
  }

  upsert(payload: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = payload;
    this.conflictKey = opts?.onConflict ?? "id";
    return this;
  }

  update(payload: Row) {
    this.op = "update";
    this.payload = payload;
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  is(col: string, val: unknown) {
    this.filters.push((r) => (r[col] ?? null) === val);
    return this;
  }

  gt(col: string, val: string) {
    this.filters.push((r) => String(r[col] ?? "") > val);
    return this;
  }

  order() {
    return this;
  }

  limit() {
    return this;
  }

  private execute(): { data: Row[]; error: null } {
    const match = (r: Row) => this.filters.every((fn) => fn(r));

    if (this.op === "insert" && this.payload) {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = items.map((item) => {
        const row = {
          id: item.id ?? `mock-${Math.random().toString(36).slice(2, 10)}`,
          created_at: item.created_at ?? new Date().toISOString(),
          ...item,
        };
        this.rows.push(row);
        return row;
      });
      return { data: inserted, error: null };
    }

    if (this.op === "upsert" && this.payload) {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const out: Row[] = [];
      for (const item of items) {
        const keyVal = item[this.conflictKey];
        const existingIdx = this.rows.findIndex(
          (r) => keyVal !== undefined && r[this.conflictKey] === keyVal
        );
        if (existingIdx >= 0) {
          this.rows[existingIdx] = { ...this.rows[existingIdx], ...item };
          out.push(this.rows[existingIdx]);
        } else {
          const row = {
            id: item.id ?? `mock-${Math.random().toString(36).slice(2, 10)}`,
            ...item,
          };
          this.rows.push(row);
          out.push(row);
        }
      }
      return { data: out, error: null };
    }

    if (this.op === "update" && this.payload) {
      const updated: Row[] = [];
      for (let i = 0; i < this.rows.length; i++) {
        if (match(this.rows[i])) {
          this.rows[i] = { ...this.rows[i], ...(this.payload as Row) };
          updated.push(this.rows[i]);
        }
      }
      return { data: updated, error: null };
    }

    if (this.op === "delete") {
      for (let i = this.rows.length - 1; i >= 0; i--) {
        if (match(this.rows[i])) {
          this.rows.splice(i, 1);
        }
      }
      return { data: [], error: null };
    }

    return { data: this.rows.filter(match), error: null };
  }

  async maybeSingle() {
    const error = this.getQueryError();
    if (error) {
      return { data: null, error };
    }
    const res = this.execute();
    return { data: res.data[0] ?? null, error: null };
  }

  async single() {
    const error = this.getQueryError();
    if (error) {
      return { data: null, error };
    }
    const res = this.execute();
    return { data: res.data[0] ?? null, error: null };
  }

  then<TResult1 = { data: Row[]; error: { message: string } | null }>(
    onfulfilled?:
      | ((value: { data: Row[]; error: { message: string } | null }) => TResult1)
      | null
  ) {
    const error = this.getQueryError();
    if (error) {
      return Promise.resolve({ data: [], error }).then(onfulfilled ?? undefined);
    }
    const res = this.execute();
    return Promise.resolve(res).then(onfulfilled ?? undefined);
  }
}

export function buildAuthContext(overrides: {
  userId?: string;
  email?: string;
  role: AppRole;
  aal?: AalLevel;
  hasVerifiedTotpFactor?: boolean;
  hasFinancePasskey?: boolean;
  accountStatus?: "ACTIVE" | "SUSPENDED" | "PENDING_RECOVERY" | "DEACTIVATED";
  employeeStatus?: "ACTIVE" | "INACTIVE" | null;
  requireMfaReset?: boolean;
  mfaVerifiedAt?: string | null;
}): AuthContext {
  const userId = overrides.userId ?? `user-${overrides.role.toLowerCase()}`;
  const isStaff = isStaffRole(overrides.role);
  return {
    userId,
    email: overrides.email ?? `${overrides.role.toLowerCase()}@nexoradigital.studio`,
    profile: {
      id: userId,
      email:
        overrides.email ?? `${overrides.role.toLowerCase()}@nexoradigital.studio`,
      full_name: `Test ${overrides.role}`,
      avatar_url: null,
      account_status: overrides.accountStatus ?? "ACTIVE",
      mfa_enabled: isStaff ? (overrides.hasVerifiedTotpFactor ?? true) : false,
      mfa_enrolled_at: isStaff ? new Date().toISOString() : null,
      mfa_verified_at:
        overrides.mfaVerifiedAt !== undefined
          ? overrides.mfaVerifiedAt
          : isStaff && (overrides.aal ?? "aal2") === "aal2"
          ? new Date().toISOString()
          : null,
      require_mfa_reset: overrides.requireMfaReset ?? false,
      require_account_recovery: false,
      last_login_at: new Date().toISOString(),
      last_login_portal: null,
      created_at: new Date().toISOString(),
    },
    role: overrides.role,
    permissions: [...ROLE_PERMISSIONS_MATRIX[overrides.role]],
    aal: overrides.aal ?? (isStaff ? "aal2" : "aal1"),
    hasVerifiedTotpFactor: overrides.hasVerifiedTotpFactor ?? isStaff,
    hasFinancePasskey: overrides.hasFinancePasskey ?? false,
    isStaff,
    employeeStatus:
      overrides.employeeStatus ??
      (overrides.role === "WORKER" ? "ACTIVE" : null),
    mfaVerifiedAt:
      overrides.mfaVerifiedAt !== undefined
        ? overrides.mfaVerifiedAt
        : new Date().toISOString(),
    sessionId: "sess-1",
  };
}
