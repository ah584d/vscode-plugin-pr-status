# Troubleshooting

## SSO errors with the correct account

Different GitHub organizations can be monitored using the same account. However,
your account's repository access and the SSO authorization of VS Code's OAuth
token are separate. Browser or Git access can work while the extension's current
token is rejected.

In **View > Output > PR Status Monitor**, an HTTP 403 with **"Resource protected
by organization SAML enforcement"** confirms that GitHub requires SSO authorization
for the token. GitHub Search may initially hide this behind HTTP 422 ("cannot be
searched"); the extension's direct PR-list fallback exposes the SAML error.
An HTTP 422 alone does not establish an SSO problem.

1. Check **Authorized OAuth Apps > GitHub for VSCode > Organization access** at
   [GitHub application settings](https://github.com/settings/applications).
   Grant organization access if required; contact your administrator if approval
   is restricted.
2. **If access is already granted but SAML errors persist**, save your work,
   open VS Code's **Accounts** menu, sign out of GitHub, and sign back in with
   the **same account**. Complete company SSO if prompted. Signing out may
   affect other extensions using that session.
3. Retry monitoring. If needed, reload the window after signing in to reconnect
   the extension. Opening the organization SSO page in a browser or reloading
   alone does not renew the extension's OAuth token.

In a confirmed troubleshooting case, organization access was already granted,
but GitHub rejected the existing VS Code token with a SAML error. Signing out
and back in restored monitoring without changing accounts, repository URLs or
permissions. The precise reason the previous token lost authorization was not
established; renewing the session resolved it.

There is no need to switch accounts if the selected account is correct.
If the same SAML error persists after signing in again, contact your GitHub
enterprise administrator with the organization, request ID, timestamp and error
text. Do not share tokens or full SSO authorization URLs; the extension omits
those URLs from diagnostics.

Rate-limit errors are separate: wait for GitHub's retry/reset time rather than
repeatedly signing in. Skipped repositories remain marked as incomplete
monitoring, not as evidence that you have no open PRs.
