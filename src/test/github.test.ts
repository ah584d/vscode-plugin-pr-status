import * as assert from "assert";
import { fetchRepositoryPRs } from "../github";
import { GitHubListedPullRequest, OctokitInstance } from "../types";

suite("Repository PR discovery", () => {
  const searchError = () =>
    Object.assign(
      new Error("The listed users and repositories cannot be searched."),
      {
        status: 422,
        response: {
          headers: { "x-github-request-id": "search-request" },
          data: {
            message: "Validation Failed",
            errors: [
              { message: "The listed users and repositories cannot be searched." },
            ],
          },
        },
      },
    );

  function listedPR(
    number: number,
    login: string | null,
  ): GitHubListedPullRequest {
    return {
      number,
      title: `PR ${number}`,
      html_url: `https://github.com/ATT-DP1/repo/pull/${number}`,
      user: login === null ? null : { login },
      base: { repo: { url: "https://api.github.com/repos/ATT-DP1/repo" } },
    };
  }

  function client(
    search: OctokitInstance["rest"]["search"]["issuesAndPullRequests"],
    list: OctokitInstance["rest"]["pulls"]["list"],
  ): OctokitInstance {
    const unexpected = async (): Promise<never> => {
      throw new Error("Unexpected API call");
    };
    return {
      rest: {
        users: { getAuthenticated: unexpected },
        search: { issuesAndPullRequests: search },
        pulls: { list, get: unexpected },
        checks: { listForRef: unexpected },
        repos: { getCombinedStatusForRef: unexpected },
      },
    };
  }

  test("recovers a Search 422 using the same client's paginated PR API and author filter", async () => {
    const pages: number[] = [];
    const logs: string[] = [];
    const octokit = client(
      async () => {
        throw searchError();
      },
      async (params) => {
        assert.strictEqual(params.owner, "ATT-DP1");
        assert.strictEqual(params.repo, "repo");
        assert.strictEqual(params.state, "open");
        assert.strictEqual(params.per_page, 100);
        pages.push(params.page);
        return {
          data:
            params.page === 1
              ? Array.from({ length: 100 }, (_, i) => listedPR(i + 1, "other"))
              : [listedPR(101, "AH584D_ATT"), listedPR(102, null)],
        };
      },
    );

    const prs = await fetchRepositoryPRs(
      octokit,
      "ATT-DP1/repo",
      "ah584d_ATT",
      (line) => logs.push(line),
    );

    assert.deepStrictEqual(pages, [1, 2]);
    assert.deepStrictEqual(prs, [
      {
        number: 101,
        title: "PR 101",
        html_url: "https://github.com/ATT-DP1/repo/pull/101",
        repository_url: "https://api.github.com/repos/ATT-DP1/repo",
      },
    ]);
    assert.ok(
      logs.some((line) => line.includes("422") && line.includes("search-request")),
    );
    assert.ok(logs.some((line) => /same.*session/i.test(line)));
    assert.ok(logs.some((line) => /recovered/i.test(line)));
  });

  test("keeps successful searches for different organizations on the existing search path", async () => {
    const queries: string[] = [];
    let listCalls = 0;
    const octokit = client(
      async ({ q }) => {
        queries.push(q);
        return { data: { items: [] } };
      },
      async () => {
        listCalls++;
        return { data: [] };
      },
    );
    for (const repoId of ["ATT-DP1/repo", "ATT-DP5/repo"]) {
      assert.deepStrictEqual(
        await fetchRepositoryPRs(octokit, repoId, "ah584d_ATT", () => {}),
        [],
      );
    }
    assert.deepStrictEqual(queries, [
      "is:pr is:open author:ah584d_ATT repo:ATT-DP1/repo",
      "is:pr is:open author:ah584d_ATT repo:ATT-DP5/repo",
    ]);
    assert.strictEqual(listCalls, 0);
  });

  test("does not recover unrelated validation errors or authentication and rate-limit failures", async () => {
    for (const status of [401, 403, 422, 429]) {
      const error = Object.assign(new Error("Request rejected"), { status });
      let listCalls = 0;
      const octokit = client(
        async () => {
          throw error;
        },
        async () => {
          listCalls++;
          return { data: [] };
        },
      );
      await assert.rejects(
        fetchRepositoryPRs(octokit, "ATT-DP1/repo", "ah584d_ATT", () => {}),
        (caught) => caught === error,
      );
      assert.strictEqual(listCalls, 0);
    }
  });

  test("reports a denied PR API request instead of treating it as zero PRs", async () => {
    const denied = Object.assign(new Error("Not Found"), {
      status: 404,
      response: {
        data: { message: "Not Found" },
        headers: { "x-github-request-id": "pulls-request" },
      },
    });
    const logs: string[] = [];
    const octokit = client(
      async () => {
        throw searchError();
      },
      async () => {
        throw denied;
      },
    );
    await assert.rejects(
      fetchRepositoryPRs(octokit, "ATT-DP1/repo", "ah584d_ATT", (line) =>
        logs.push(line),
      ),
      (error) => error === denied,
    );
    assert.ok(
      logs.some(
        (line) =>
          line.includes("/pulls") &&
          line.includes("404") &&
          line.includes("pulls-request"),
      ),
    );
    assert.ok(logs.some((line) => /hidden|not found/i.test(line)));
    assert.ok(!logs.some((line) => /recovered/i.test(line)));
  });

  test("accepts an empty successful PR listing as checked rather than inaccessible", async () => {
    const logs: string[] = [];
    const octokit = client(
      async () => {
        throw searchError();
      },
      async () => ({ data: [] }),
    );
    const prs = await fetchRepositoryPRs(
      octokit,
      "ATT-DP1/repo",
      "ah584d_ATT",
      (line) => logs.push(line),
    );
    assert.deepStrictEqual(prs, []);
    assert.ok(logs.some((line) => /Recovered.*0 open PR/.test(line)));
  });

  test("discards partial PR pages when a later fallback page fails", async () => {
    const denied = Object.assign(new Error("Forbidden"), { status: 403 });
    const octokit = client(
      async () => {
        throw searchError();
      },
      async ({ page }) => {
        if (page === 2) {
          throw denied;
        }
        return {
          data: Array.from({ length: 100 }, (_, i) =>
            listedPR(i + 1, "ah584d_ATT"),
          ),
        };
      },
    );
    await assert.rejects(
      fetchRepositoryPRs(octokit, "ATT-DP1/repo", "ah584d_ATT", () => {}),
      (error) => error === denied,
    );
  });
});
