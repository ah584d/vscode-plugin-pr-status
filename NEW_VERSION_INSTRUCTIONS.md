## to debug and install local build

- work only from branch and open PRs
- in package.json increment last number of "version": "0.0.1-dev.6", the last version of local build is saved in key "\_last_dev_versioning_for_cache", we must increment the version of the local build otherwise the cache mechanism of vscode won't reflect the changes done in last build

- run : `pnpm build` and install manually file pr-status-monitor-0.0.1-dev.XX.vsix

====> When the code is ready to de deployed to the microsoft marketplace run, do these things before merging the PR to main :

- update the followings fields in package.json : "version" + "\_last_dev_versioning_for_cache"
- update version field in file .well-known/ai-plugin.json (same number as above)
- update file CHANGELOG.md
- `pnpm publish:login` if I'm not yet logged in
- `pnpm publish_to_marketplace`
- update version in post_publish_tag_1 + post_publish_tag_2
- update last tag with post_publish_tag_1 and post_publish_tag_1 and adapt the correct version number
- publish i cusrsor market place

## Badge for README

- https://vsmarketplacebadges.dev/
- item name: ah584d.pr-status-monitor
