import { GitHubPullRequest, OctokitInstance } from "./types";
import { formatGitHubApiError, getGitHubApiErrorDetails } from "./utils";

export async function fetchRepositoryPRs(
  octokit: OctokitInstance,
  repoId: string,
  username: string,
  log: (message: string) => void,
): Promise<GitHubPullRequest[]> {
  try {
    const { data } = await octokit.rest.search.issuesAndPullRequests({
      q: `is:pr is:open author:${username} repo:${repoId}`,
      per_page: 50,
    });
    return data.items;
  } catch (error) {
    for (const line of formatGitHubApiError(
      error,
      "GET /search/issues",
      repoId,
      username,
    )) {
      log(line);
    }
    if (!getGitHubApiErrorDetails(error).isSearchUnavailable) {
      throw error;
    }
  }

  const [owner, repo] = repoId.split("/");
  log(
    `Trying GET /repos/${repoId}/pulls with the same authenticated session; no account or credential change.`,
  );
  const prs: GitHubPullRequest[] = [];
  try {
    for (let page = 1; ; page++) {
      const { data } = await octokit.rest.pulls.list({
        owner,
        repo,
        state: "open",
        per_page: 100,
        page,
      });
      for (const pr of data) {
        if (pr.user?.login.toLowerCase() === username.toLowerCase()) {
          prs.push({
            number: pr.number,
            title: pr.title,
            html_url: pr.html_url,
            repository_url: pr.base.repo.url,
          });
        }
      }
      if (data.length < 100) {
        break;
      }
    }
  } catch (error) {
    for (const line of formatGitHubApiError(
      error,
      `GET /repos/${repoId}/pulls`,
      repoId,
      username,
    )) {
      log(line);
    }
    throw error;
  }
  log(
    `Recovered ${repoId} through the PR API: ${prs.length} open PR(s) authored by ${username}. ` +
      "Search failed, but the same authenticated session can read this repository's PRs.",
  );
  return prs;
}
