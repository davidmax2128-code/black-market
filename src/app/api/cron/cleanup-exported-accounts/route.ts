import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StorageObject {
  bucket: string;
  path: string;
}

function isMissingAuthUser(error: { message: string; status?: number }) {
  return error.status === 404 || /user.*not found/i.test(error.message);
}

async function recordPurgeError(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  userId: string,
  message: string
) {
  const { error } = await supabase
    .from("exported_account_purge_queue")
    .update({ last_error: message, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) {
    console.error("Could not record exported account cleanup failure.", {
      userId,
      error: error.message,
    });
  }
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: jobs, error: lookupError } = await supabase
    .from("exported_account_purge_queue")
    .select("user_id, role")
    .lte("delete_after", new Date().toISOString())
    .order("delete_after", { ascending: true })
    .limit(100);

  if (lookupError) {
    console.error("Could not look up exported account deletion jobs.", lookupError);
    return NextResponse.json(
      { error: "Could not look up exported account deletion jobs." },
      { status: 500 }
    );
  }

  let deletedAccounts = 0;
  let failedAccounts = 0;
  for (const job of jobs ?? []) {
    const { data: result, error: purgeError } = await supabase.rpc(
      "purge_exported_account_data",
      { p_user_id: job.user_id, p_role: job.role }
    );
    if (purgeError) {
      failedAccounts += 1;
      console.error("Could not purge exported account data.", {
        userId: job.user_id,
        error: purgeError.message,
      });
      await recordPurgeError(supabase, job.user_id, purgeError.message);
      continue;
    }

    if (!result?.eligible) continue;

    const storageObjects = Array.isArray(result.storage_objects)
      ? (result.storage_objects as StorageObject[])
      : [];
    const objectsByBucket = new Map<string, Set<string>>();
    for (const object of storageObjects) {
      if (!object || typeof object.bucket !== "string" || typeof object.path !== "string") {
        continue;
      }
      const paths = objectsByBucket.get(object.bucket) ?? new Set<string>();
      paths.add(object.path);
      objectsByBucket.set(object.bucket, paths);
    }

    let storageError: string | null = null;
    for (const [bucket, paths] of objectsByBucket) {
      const pathList = [...paths];
      for (let offset = 0; offset < pathList.length; offset += 100) {
        const { error } = await supabase.storage
          .from(bucket)
          .remove(pathList.slice(offset, offset + 100));
        if (error) {
          storageError = error.message;
          break;
        }
      }
      if (storageError) break;
    }
    if (storageError) {
      failedAccounts += 1;
      console.error("Could not remove exported account files.", {
        userId: job.user_id,
        error: storageError,
      });
      await recordPurgeError(supabase, job.user_id, storageError);
      continue;
    }

    const { error: authDeleteError } = await supabase.auth.admin.deleteUser(job.user_id);
    if (authDeleteError && !isMissingAuthUser(authDeleteError)) {
      failedAccounts += 1;
      console.error("Could not delete exported account authentication.", {
        userId: job.user_id,
        error: authDeleteError.message,
      });
      await recordPurgeError(supabase, job.user_id, authDeleteError.message);
      continue;
    }

    const { error: queueDeleteError } = await supabase
      .from("exported_account_purge_queue")
      .delete()
      .eq("user_id", job.user_id);
    if (queueDeleteError) {
      failedAccounts += 1;
      console.error("Could not finalize exported account deletion.", {
        userId: job.user_id,
        error: queueDeleteError.message,
      });
      await recordPurgeError(supabase, job.user_id, queueDeleteError.message);
      continue;
    }
    deletedAccounts += 1;
  }

  return NextResponse.json({
    ok: failedAccounts === 0,
    deletedAccounts,
    failedAccounts,
  }, { status: failedAccounts ? 500 : 200 });
}
