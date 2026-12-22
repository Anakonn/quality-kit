# Publish Quality Kit

The [publish workflow](../.github/workflows/publish.yml) runs when a new stable
`vMAJOR.MINOR.PATCH` tag is pushed to `Anakonn/quality-kit`. Pushing a branch or
manually running **Verify** only runs checks. Prerelease tags are rejected.

## Choose a verification run

Pushes to `main` and pull requests run [Verify](../.github/workflows/ci.yml)
on Linux x64 with Node 24 and 26. A newer commit supersedes an unfinished
check for the same branch or pull request.

To check Apple Silicon, run **Verify** manually and select the macOS option.
This runs only macOS arm64 with Node 24 and 26. Leaving the option off runs
Linux. Manual checks run independently of pushes. The release workflow
always checks both platforms and uploads the tested Linux Node 24 archive.

## Release a version

1. Bump `version` in `package.json`, run `pnpm test` and `pnpm run quality`, and
   land the change on `main`. Use a new version higher than the current npm release.
2. Check the exact release commit and push just its tag.

   ```sh
   git switch main
   git pull --ff-only
   git log -1 --oneline
   version=$(node -p 'require("./package.json").version')
   git tag -a "v$version" -m "Quality Kit $version"
   git push origin "refs/tags/v$version"
   ```

3. Follow [Publish to npm](https://github.com/Anakonn/quality-kit/actions/workflows/publish.yml).
   The tagged commit must belong to `main` and match the package version. The
   [CI matrix](../.github/workflows/ci.yml) tests on Linux and macOS with Node 24
   and 26. Each job installs one tarball with npm, pnpm and Bun. After all four
   pass, the publish job downloads the tested Linux/Node 24 tarball, checks its
   identity and publishes it without running package scripts.
4. Allow time for registry propagation. Check the version, integrity and
   provenance link against the successful run.

   ```sh
   npm view "quality-kit@$version" version dist.integrity dist.attestations
   npm view quality-kit dist-tags.latest
   ```

If a run fails, check npm before retrying. For a transient failure before
publication, rerun the failed jobs while the artifact is available, or rerun
the full workflow. For a source fix, use a new commit and version. Never move
a published tag or reuse a published version.

## Trust configuration

The GitHub environment `npm` permits only tags matching `v*`. Configure the
[npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for
`Anakonn/quality-kit`, workflow filename `publish.yml`, environment `npm`.
Allow direct publishing. Separate dist-tag management is unnecessary.
Keep access to push release tags limited to trusted maintainers.

Only the publish job receives `id-token: write`. The GitHub-hosted runner uses
the npm CLI bundled with Node.js 24.24.0 to exchange its OIDC identity for a
short-lived grant. npm includes provenance automatically. No npm token secret
is needed. Update the publisher configuration if the repository, workflow
filename or environment changes.
