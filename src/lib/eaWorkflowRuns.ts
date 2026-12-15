export type EaWorkflowRun = {
  id: number;
  path: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  event: string;
};

export async function readEaGitHubResponse(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`GitHub Actions returned ${response.status}`);
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch {
    throw new Error("GitHub Actions returned invalid JSON.");
  }
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function parseEaWorkflowRun(value: unknown): EaWorkflowRun {
  const run = asObject(value);
  if (
    !run ||
    typeof run.id !== "number" ||
    !Number.isSafeInteger(run.id) ||
    typeof run.path !== "string" ||
    typeof run.status !== "string" ||
    (run.conclusion !== null && typeof run.conclusion !== "string") ||
    typeof run.created_at !== "string" ||
    typeof run.event !== "string"
  ) {
    throw new Error("GitHub returned an invalid workflow run.");
  }

  return {
    id: run.id,
    path: run.path,
    status: run.status,
    conclusion: run.conclusion,
    created_at: run.created_at,
    event: run.event,
  };
}

export function parseEaWorkflowRuns(value: unknown): EaWorkflowRun[] {
  const response = asObject(value);
  if (!response || !Array.isArray(response.workflow_runs)) {
    throw new Error("GitHub returned an invalid workflow run list.");
  }
  return response.workflow_runs.map(parseEaWorkflowRun);
}

export function findDispatchedEaWorkflowRun(
  runs: EaWorkflowRun[],
  previousRunId: number,
  workflowPath: string,
) {
  return runs.find((run) =>
    run.id > previousRunId &&
    run.event === "workflow_dispatch" &&
    run.path.split("@")[0] === workflowPath
  ) ?? null;
}
