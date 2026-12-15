import "server-only";
import {
  findDispatchedEaWorkflowRun,
  parseEaWorkflowRun,
  parseEaWorkflowRuns,
  readEaGitHubResponse,
  type EaWorkflowRun,
} from "@/lib/eaWorkflowRuns";

const WORKFLOW = "ea-import.yml";
const ACTIONS = "https://api.github.com/repos/Mateus-Tieppo/armelindb/actions";
const WORKFLOW_PATH = `.github/workflows/${WORKFLOW}`;
const RUN_LOOKUP_TIMEOUT_MS = 8_000;
const RUN_LOOKUP_INTERVAL_MS = 500;

async function github(path: string, init?: RequestInit, timeoutMs = 8_000): Promise<unknown> {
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
    signal: AbortSignal.timeout(timeoutMs),
  });
  return readEaGitHubResponse(response);
}

let dispatchInFlight: Promise<number> | undefined;

export function requestEaImport(): Promise<number> {
  dispatchInFlight ??= findOrDispatch().finally(() => { dispatchInFlight = undefined; });
  return dispatchInFlight;
}

async function findOrDispatch() {
  const runs = parseEaWorkflowRuns(await github(`workflows/${WORKFLOW}/runs?branch=main&per_page=1`));
  const [latest] = runs;
  if (latest && latest.status !== "completed") {
    return latest.id;
  }

  const previousRunId = latest?.id ?? 0;
  await github(`workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main" }),
  });
  return findNewRun(previousRunId);
}

async function findNewRun(previousRunId: number): Promise<number> {
  const deadline = Date.now() + RUN_LOOKUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const runs = parseEaWorkflowRuns(await github(
      `workflows/${WORKFLOW}/runs?branch=main&event=workflow_dispatch&per_page=5`,
      undefined,
      3_000,
    ));
    const run = findDispatchedEaWorkflowRun(runs, previousRunId, WORKFLOW_PATH);
    if (run) return run.id;
    await new Promise((resolve) => setTimeout(resolve, RUN_LOOKUP_INTERVAL_MS));
  }
  throw new Error("GitHub accepted the import request, but its workflow run did not appear.");
}

export async function eaImportStatus(runId: number) {
  const run: EaWorkflowRun = parseEaWorkflowRun(await github(`runs/${runId}`));
  if (run.path.split("@")[0] !== WORKFLOW_PATH) throw new Error("Unexpected workflow");
  if (run.status !== "completed") return "pending";
  return run.conclusion === "success" ? "success" : "failed";
}
