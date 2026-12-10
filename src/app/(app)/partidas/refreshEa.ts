"use server";

import { getSession } from "@/lib/auth";
import { eaImportStatus, requestEaImport } from "@/lib/eaImportWorkflow";
import { getSupabaseEnv } from "@/lib/supabase/env";

export async function startEaRefresh() {
  if (!getSupabaseEnv() || !process.env.EA_IMPORT_GITHUB_TOKEN) return { status: "unavailable" as const };
  try {
    if ((await getSession()).status !== "member") return { status: "forbidden" as const };
    return { status: "started" as const, runId: await requestEaImport() };
  } catch {
    return { status: "failed" as const };
  }
}

export async function checkEaRefresh(runId: number) {
  if (!getSupabaseEnv() || !process.env.EA_IMPORT_GITHUB_TOKEN || !Number.isSafeInteger(runId) || runId < 1) return "failed";
  try {
    if ((await getSession()).status !== "member") return "failed";
    return await eaImportStatus(runId);
  } catch {
    return "unavailable";
  }
}
