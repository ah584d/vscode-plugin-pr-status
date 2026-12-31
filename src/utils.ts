import {
  CheckResult,
  GitRepository,
  GitHubCheckRun,
  GitHubApiErrorDetails,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeLogText(value: string): string {
  return value
    .replaceAll(/\p{Cc}|\p{Zl}|\p{Zp}/gu, " ")
    .replaceAll(/\b(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]+\b/g, "<REDACTED>")
    .replaceAll(
      /https:\/\/[^\s"'<>]*[?&]authorization_request=[^\s"'<>]*/g,
      "[SSO authorization URL omitted]",
    );
}

function githubErrorMessages(data: Record<string, unknown>): string[] {
  const messages: string[] = [];
  if (typeof data.message === "string") {
    messages.push(data.message);
  }
  if (Array.isArray(data.errors)) {
    for (const detail of data.errors) {
      if (isRecord(detail) && typeof detail.message === "string") {
        messages.push(detail.message);
      }
    }
  }
  return messages;
}

export function getGitHubApiErrorDetails(error: unknown): GitHubApiErrorDetails {
  const record = isRecord(error) ? error : {};
  const response = isRecord(record.response) ? record.response : {};
  const data = isRecord(response.data) ? response.data : {};
  const status =
    typeof record.status === "number" ? record.status : response.status;
  const messages = githubErrorMessages(data);
  // Octokit's exception can include request details; only use it for matching,
  // never as log output.
  const searchMessage = typeof record.message === "string" ? record.message : "";
  return {
    status: typeof status === "number" ? status : undefined,
    message:
      messages.length > 0
        ? sanitizeLogText(messages.join("; "))
        : "No structured GitHub error message was returned.",
    headers: isRecord(response.headers) ? response.headers : {},
    isSearchUnavailable:
      status === 422 &&
      /cannot be searched/i.test([...messages, searchMessage].join(" ")),
  };
}

function githubHeader(
  details: GitHubApiErrorDetails,
  name: string,
): string | undefined {
  const value = details.headers[name];
  return typeof value === "string" || typeof value === "number"
    ? sanitizeLogText(String(value))
    : undefined;
}

function isGitHubSSORequired(details: GitHubApiErrorDetails): boolean {
  return (
    githubHeader(details, "x-github-sso")?.startsWith("required") === true ||
    (details.status === 403 &&
      /Resource protected by organization SAML enforcement/i.test(details.message))
  );
}

function githubErrorGuidance(
  details: GitHubApiErrorDetails,
  organization: string,
): string {
  const sso = githubHeader(details, "x-github-sso");
  if (isGitHubSSORequired(details)) {
    return (
      `GitHub explicitly requires SSO authorization for organization ${organization}. ` +
      "The current VS Code GitHub session is not authorized; this does not mean your account lacks repository access."
    );
  }
  if (sso?.startsWith("partial-results")) {
    return `GitHub reports partial SSO results. Check the VS Code OAuth application's access to organization ${organization}.`;
  }
  if (
    details.status === 429 ||
    (details.status === 403 &&
      (githubHeader(details, "x-ratelimit-remaining") === "0" ||
        githubHeader(details, "retry-after") !== undefined ||
        /rate limit/i.test(details.message)))
  ) {
    return "GitHub rate limit reached. Wait for the retry/reset time; changing accounts is not indicated.";
  }
  if (details.status === 401) {
    return "GitHub rejected this session's credentials. Sign in again through VS Code's GitHub authentication provider.";
  }
  if (details.status === 404) {
    return `Repository not found or hidden from this OAuth session. Verify its URL and organization ${organization}'s SSO/OAuth app approval and repository permissions.`;
  }
  if (details.status === 403) {
    return `GitHub forbids this request. Organization ${organization}'s OAuth app policy, SSO authorization or repository permissions may block this session.`;
  }
  if (details.isSearchUnavailable) {
    return "GitHub Search rejected this repository query. This does not prove that the repository's PR API is inaccessible or that a different account is required.";
  }
  return "The request failed; the response does not establish an account or SSO problem.";
}

export function formatGitHubApiError(
  error: unknown,
  endpoint: string,
  repoId: string,
  username: string,
): string[] {
  const details = getGitHubApiErrorDetails(error);
  const organization = sanitizeLogText(repoId.split("/")[0]);
  const lines = [
    `GitHub API failure: ${endpoint} for ${repoId} ` +
      `(organization ${organization}, account "${username}"): HTTP ${details.status ?? "unknown"}; ` +
      `request-id=${githubHeader(details, "x-github-request-id") ?? "not supplied"}`,
    `  GitHub message: ${details.message}`,
    `  ${githubErrorGuidance(details, organization)}`,
  ];
  if (isGitHubSSORequired(details)) {
    lines.push(
      '  Check "GitHub for VSCode" > Organization access at https://github.com/settings/applications.',
      "  If access is already granted: save your work, open VS Code's Accounts menu, sign out of GitHub, " +
        "then sign back in with the same account and complete company SSO if prompted. This may affect other extensions using that session.",
      "  Opening SSO in the browser or reloading the window does not renew the extension's token. " +
        "After signing in again, retry monitoring; if needed, reload the window to reconnect the extension.",
    );
  }
  for (const name of [
    "x-oauth-scopes",
    "x-accepted-oauth-scopes",
    "x-ratelimit-remaining",
    "x-ratelimit-reset",
    "retry-after",
  ]) {
    const value = githubHeader(details, name);
    if (value !== undefined) {
      lines.push(`  ${name}: ${value}`);
    }
  }
  return lines.map(sanitizeLogText);
}

export function buildMonitoringWarning(
  totalRepos: number,
  skippedRepos: string[],
): string {
  return (
    `Incomplete monitoring: ${totalRepos - skippedRepos.length}/${totalRepos} repositories checked. ` +
    `Unchecked: ${skippedRepos.join(", ")}. See the PR Status Monitor output for API diagnostics.`
  );
}

/**
 * Extract GitHub repository IDs from git remotes
 */
export function extractGitHubRepoIds(
  repositories: GitRepository[],
): Set<string> {
  const uniqueRepoIds = new Set<string>();

  for (const activeRepo of repositories) {
    const remotes = activeRepo.state.remotes || [];
    for (const remote of remotes) {
      if (!remote.fetchUrl) {
        continue;
      }
      // Also accept SSH host aliases like `github.com-work` used in ~/.ssh/config
      // for enterprise/SSO accounts (e.g. `git@github.com-work:owner/repo.git`).
      const match = remote.fetchUrl.match(
        /github\.com(?:-[^:/]+)?[:/](.+)\/(.+?)(\.git)?$/,
      );
      if (match) {
        uniqueRepoIds.add(`${match[1]}/${match[2]}`);
      }
    }
  }

  return uniqueRepoIds;
}

// Conclusions that are NOT failures (everything else counts as red)
const NON_FAILING_CONCLUSIONS = ["success", "skipped", "neutral"];

/**
 * Determine PR status from GitHub check runs.
 *
 * Only GitHub Actions runs are considered — code-review gate checks and any
 * other non-CI app checks are excluded.
 *
 * A run is a failure when it completes with any conclusion outside of
 * success/skipped/neutral (e.g. failure, timed_out, cancelled, stale,
 * action_required, or any future conclusion GitHub may add).
 */
export function determineStatusFromChecks(
  allRuns: GitHubCheckRun[],
): CheckResult {
  // Exclude code-review gate checks; keep only GitHub Actions CI runs.
  const runs = allRuns.filter((run) => run.app?.slug === "github-actions");

  if (runs.length === 0) {
    return { dot: "🟢", statusText: "Passing" };
  }

  // Any completed run whose conclusion is not in the non-failing set is red.
  const hasFailed = runs.some(
    (run) =>
      run.status === "completed" &&
      !NON_FAILING_CONCLUSIONS.includes(run.conclusion ?? ""),
  );

  // Failed takes priority over pending.
  if (hasFailed) {
    return { dot: "🔴", statusText: "Failed" };
  }

  const isPending = runs.some((run) => run.status !== "completed");
  if (isPending) {
    return { dot: "🟠", statusText: "Pending" };
  }

  return { dot: "🟢", statusText: "Passing" };
}

/**
 * Determine PR status from individual commit statuses, filtering out code review checks
 */
export function determineStatusFromCommitStatuses(
  statuses: Array<{ state: string; context: string }>,
): CheckResult {
  // Filter out code review and other non-CI contexts
  const ciStatuses = statuses.filter((s) => {
    const ctx = s.context.toLowerCase();
    // Exclude common review/approval contexts
    return (
      !ctx.includes("review") &&
      !ctx.includes("approval") &&
      !ctx.includes("pr-status")
    );
  });

  if (ciStatuses.length === 0) {
    return { dot: "🟢", statusText: "Passing" };
  }

  // Check for any failures
  const hasFailed = ciStatuses.some(
    (s) => s.state === "failure" || s.state === "error",
  );
  if (hasFailed) {
    return { dot: "🔴", statusText: "Failed" };
  }

  // Check for pending
  const isPending = ciStatuses.some((s) => s.state === "pending");
  if (isPending) {
    return { dot: "🟠", statusText: "Pending" };
  }

  // All CI statuses are successful
  return { dot: "🟢", statusText: "Passing" };
}

/**
 * Build status bar text from PR counts
 */
export function buildStatusBarText(
  totalPRs: number,
  successCount: number,
  failureCount: number,
  pendingCount: number,
): string {
  let statusString = `\$(git-pull-request) ${totalPRs} PRs |`;
  if (successCount > 0) {
    statusString += ` 🟢${successCount}`;
  }
  if (failureCount > 0) {
    statusString += ` 🔴${failureCount}`;
  }
  if (pendingCount > 0) {
    statusString += ` 🟠${pendingCount}`;
  }
  return statusString;
}

/**
 * Build tooltip line for a PR
 */
export function buildTooltipLine(
  prDot: string,
  repoPrefix: string,
  prNumber: number,
  prTitle: string,
  prStatusText: string,
): string {
  return `${prDot} ${repoPrefix}#${prNumber}: ${prTitle} (${prStatusText})`;
}

/**
 * Build tooltip text from lines
 */
export function buildTooltipText(lines: string[]): string {
  return `Your Open PRs:\n\n${lines.join("\n")}\n\nClick to select a PR to open.`;
}

/**
 * Extract repository owner and name from repository URL
 */
export function extractRepoInfo(repositoryUrl: string): {
  owner: string;
  repo: string;
} {
  const repoUrlMatch = repositoryUrl.match(/repos\/(.+)\/(.+)$/);
  return {
    owner: repoUrlMatch ? repoUrlMatch[1] : "",
    repo: repoUrlMatch ? repoUrlMatch[2] : "",
  };
}

/**
 * Create PR key for tracking status changes
 */
export function createPRKey(
  owner: string,
  repo: string,
  prNumber: number,
): string {
  return `${owner}/${repo}#${prNumber}`;
}

/**
 * Get repository prefix for multi-repo scenarios
 */
export function getRepoPrefix(
  repoName: string,
  hasMultipleRepos: boolean,
): string {
  return hasMultipleRepos ? `[${repoName}] ` : "";
}

/**
 * Build GitHub search query for finding user's PRs
 */
export function buildGitHubSearchQuery(
  uniqueRepoIds: Set<string>,
  username: string,
): string {
  const repoQueries = Array.from(uniqueRepoIds)
    .map((id) => `repo:${id}`)
    .join(" ");
  return `is:pr is:open author:${username} ${repoQueries}`;
}

/**
 * Build QuickPick items from PR list
 */
export function buildQuickPickItems(
  prs: Array<{ status: string; repo: string; title: string; url: string }>,
) {
  return prs.map((pr) => ({
    label: `${pr.status} ${pr.repo ? `[${pr.repo}] ` : ""}${pr.title}`,
    description: pr.url,
    url: pr.url,
  }));
}

/**
 * Build notification message for PR status change
 */
export function buildNotificationMessage(
  statusChange: "success" | "failure",
  repoPrefix: string,
  prNumber: number,
): string {
  if (statusChange === "success") {
    return `✅ PR ${repoPrefix}#${prNumber} is now passing!`;
  } else {
    return `❌ PR ${repoPrefix}#${prNumber} has failed!`;
  }
}

/**
 * Format PR status data as a table
 */
export function formatPRTable(
  prData: Array<{
    status: string;
    repo: string;
    prNumber: number;
    title: string;
    sha: string;
    checksInfo: string;
  }>,
): string {
  if (prData.length === 0) {
    return "No PRs to display";
  }

  // Calculate column widths
  const maxRepoLen = Math.max(4, ...prData.map((pr) => pr.repo.length));
  const maxPRLen = Math.max(
    3,
    ...prData.map((pr) => pr.prNumber.toString().length),
  );
  const maxChecksLen = Math.max(6, ...prData.map((pr) => pr.checksInfo.length));

  // Build header (no borders, just spacing)
  const header = `Status  ${"Repo".padEnd(maxRepoLen)}  ${"PR#".padEnd(maxPRLen)}  Title                                                       ${"SHA".padEnd(7)}  ${"Checks".padEnd(maxChecksLen)}`;
  const separator = "─".repeat(header.length);

  // Build rows
  const rows = prData.map((pr) => {
    const truncatedTitle =
      pr.title.length > 60 ? pr.title.substring(0, 57) + "..." : pr.title;
    return `${pr.status}  ${pr.repo.padEnd(maxRepoLen)}  ${pr.prNumber.toString().padEnd(maxPRLen)}  ${truncatedTitle.padEnd(60)}  ${pr.sha.padEnd(7)}  ${pr.checksInfo.padEnd(maxChecksLen)}`;
  });

  // Combine all parts
  return [header, separator, ...rows].join("\n");
}
