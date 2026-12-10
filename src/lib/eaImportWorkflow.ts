import "server-only";

const WORKFLOW = "ea-import.yml";
const ACTIONS = "https://api.github.com/repos/Mateus-Tieppo/armelindb/actions";
const RECENT_RUN_MS = 30_000;

type WorkflowRun = {
  id: number;
  path: string;
  status: string;
  conclusion: string | null;
  created_at: string;
};

async function github(path: string, init?: RequestInit) {
  const response = await fetch(`${ACTIONS}/${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.EA_IMPORT_GITHUB_TOKEN}`,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2026-03-10",
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`GitHub Actions returned ${response.status}`);
  return response.json();
}

let dispatchInFlight: Promise<number> | undefined;

export function requestEaImport(): Promise<number> {
  dispatchInFlight ??= findOrDispatch().finally(() => { dispatchInFlight = undefined; });
  return dispatchInFlight;
}

async function findOrDispatch() {
  const runs: { workflow_runs: WorkflowRun[] } = await github(`workflows/${WORKFLOW}/runs?branch=main&per_page=1`);
  const [latest] = runs.workflow_runs;
  if (latest && (latest.status !== "completed" || Date.now() - Date.parse(latest.created_at) < RECENT_RUN_MS)) {
    return latest.id;
  }

  const result: { workflow_run_id?: number } = await github(`workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main" }),
  });
  if (!Number.isSafeInteger(result.workflow_run_id) || !result.workflow_run_id) throw new Error("Missing import run ID");
  return result.workflow_run_id;
}

export async function eaImportStatus(runId: number) {
  const run: WorkflowRun = await github(`runs/${runId}`);
  if (run.path.split("@")[0] !== `.github/workflows/${WORKFLOW}`) throw new Error("Unexpected workflow");
  if (run.status !== "completed") return "pending";
  return run.conclusion === "success" ? "success" : "failed";
}
