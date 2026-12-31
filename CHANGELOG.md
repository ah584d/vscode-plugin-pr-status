# Change Log

All notable changes to the "pr-status-monitor" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.0.19] - 2027-xx-xx


## [0.0.18] - 2026-12-31

### Fixed

- When GitHub Search returns HTTP 422 for a repository it cannot search, the extension now tries the repository's pull request API using the same signed-in account. This recovers open PRs when the account can still read them and exposes the underlying access error when it cannot.
- The status bar warns when some repositories could not be checked and shows an offline state when all repository queries fail, instead of reporting that there are no open PRs.

### Changed

- GitHub API failure details are logged even when verbose logging is off. The output distinguishes confirmed SAML SSO failures from search errors and rate limits, and no longer includes full SSO authorization URLs.
- Added a [troubleshooting guide](./TROUBLESHOOTING.md) for missing PRs, organization SSO, and renewing a GitHub session without switching accounts.

## [0.0.16] - 2026-10-01

### Added

- **Multi-account GitHub support** — new `PR Monitor: Switch GitHub Account` command (Command Palette) lets you pick which signed-in GitHub session the extension should use. Essential when you have both a personal and an enterprise/EMU account signed into VS Code.
- **Verbose logging option** — new `prStatusMonitor.verboseLogging` setting (default `false`) to show diagnostic lines (per-repo search queries, authenticated user, token scopes) in the output channel. Toggle takes effect immediately without a reload.
- Startup log now prints the active GitHub account label (`Using GitHub account: <label>`) so the signed-in identity is always visible.
- SSH host aliases for enterprise/SSO accounts (e.g. `git@github.com-work:owner/repo.git`) are now recognized when extracting repository IDs from git remotes.

### Changed

- PR search now runs **one query per repository** instead of a single combined query. A failing or inaccessible repo (SSO not authorized, no permission, wrong host) is now logged and skipped instead of aborting the entire search.
- Error logs for failed per-repo searches now include the HTTP status, the `x-github-sso` header (with the exact authorization URL) when present, and a hint pointing to <https://github.com/settings/applications> for OAuth-app authorization.

## [0.0.15] - 2026-07-27

### Added

- **Telemetry support** — Added Application Insights telemetry tracking to understand feature usage and improve the extension (respects VS Code's telemetry settings)
- **GitHub Actions workflow** — Automated issue summarization using AI for new issues
- **Enhanced AI integration** — New documentation and configuration files (ai-config.json, .instructions.md) for better GitHub Copilot support
- **Visual demonstration** — Added animated GIF showing extension features in action

### Changed

- Update README with better documentation and usage examples
- Improved project structure with comprehensive AI-friendly documentation

### Tests

- Added additional unit tests for better code coverage

## [0.0.14] - 2026-07-01

### Added

- **Automatic investigation prompt firing** — when `prStatusMonitor.showInvestigateOnFailure` is enabled, Copilot Chat now opens automatically with investigation context whenever a PR fails, in addition to showing the notification button.

### Changed

- Code formatting improvements for better readability

### Tests

- Added comprehensive unit tests for automatic prompt firing behavior
- Tests cover single and multiple PR failures with feature enabled/disabled
- Tests verify correct PR numbers and URLs are passed to investigation chat

## [0.0.13] - 2026-06-30

### Added

- **Copilot-powered failure investigation** — new `prStatusMonitor.showInvestigateOnFailure` setting (default: `false`). When enabled, PR failure notifications show an "Investigate" button that opens Copilot Chat with a pre-filled prompt explaining the failure context.

## [0.0.12] - 2026-06-25

### Added

- Enhanced AI integration for better GitHub Copilot support and assistance
- Comprehensive project documentation for AI tools
- New visual assets and screenshots

### Changed

- Updated documentation with clearer usage instructions
- Improved branding and extension description

## [0.0.11] - 2026-06-21

### Added

- Detailed documentation of PR status determination logic
- Versioning guidelines for maintainers
- Comprehensive unit test coverage for core functionality

### Changed

- Improved PR status calculation accuracy
- Better handling of complex CI workflow states

### Fixed

- Status calculation now properly handles all PR states
- Fixed edge cases in CI status detection

## [0.0.10] - 2026-06-16

### Added

- Notification feature with visual feedback

### Changed

- Major code architecture refactoring for improved maintainability
- Better separation of concerns with modular design
- Improved code testability

## [0.0.9] - 2026-06-18

### Fixed

- Fixed issue with missing code review status detection
- Improved handling of PRs without review requirements

### Changed

- Enhanced test coverage for edge cases
- Updated documentation

## [0.0.8] - 2026-06-12

### Added

- Comprehensive unit test suite for reliability
- Testing documentation and infrastructure

### Changed

- Improved development workflow
- Updated license information
- Better code quality with enhanced testing
