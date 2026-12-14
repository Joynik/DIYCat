# DIYCat distribution for Apple Silicon

## Install and update

Once the Homebrew tap contains the first release, install DIYCat with this command.

```sh
brew install --cask joynik/tap/diycat
```

The cask installs `DIYCat.app` and links the bundled `diycat` command. It removes the macOS
quarantine attribute from the installed app. The build uses an ad hoc signature and has no Apple
notarization.

For subsequent releases, wait for the Homebrew workflow to finish, then run both commands.

```sh
brew update
brew upgrade --cask joynik/tap/diycat
```

## Prepare a release

```text
Tag → Tests and build → DMG verification → GitHub Release → Joynik/homebrew-tap main
```

1. Set the version in `src-tauri/Cargo.toml` and update `src-tauri/Cargo.lock`.
2. Move the unreleased changes in `CHANGELOG.md` under a dated heading such as
   `## 0.1.0 — 2026-12-14`.
3. Verify the build, commit the changes and obtain approval to publish.
4. Push `main` and the matching `MAJOR.MINOR.PATCH` tag without a leading `v`.

Pushing only `main` does not publish a release. The tag triggers the
[macOS build workflow](../.github/workflows/build-macos.yml). It runs the tests, checks the app
version, builds an arm64 disk image and verifies the signature inside the mounted image.

## Update the Homebrew tap

After publication, the [Homebrew workflow](../.github/workflows/homebrew.yml) checks that the tag
matches the latest stable release. It reads the SHA-256 digest for
`DIYCat-<version>-macos-arm64.dmg` from GitHub and pushes the changes over SSH to `main` in
`Joynik/homebrew-tap`.

On the first release, the workflow creates `Casks/diycat.rb`, lists DIYCat in the tap README and
excludes it from the daily third-party package updater.

The tap grants write access to the **DIYCat release updater** deploy key. The DIYCat repository
stores the private key in the `HOMEBREW_TAP_SSH_KEY` Actions secret. Limit workflow edits and tag
creation to trusted maintainers.

If publication succeeds but the tap update fails, run **Update Homebrew tap** manually in GitHub
Actions. Enter the published version without a leading `v`. The workflow skips older releases and
creates a commit only when files change.

## Start a missing tag build

If a tag exists but GitHub Actions shows no run, check that the workflow is active and the tagged
commit includes the manual trigger. After approval to publish, run the workflow against that tag.
Replace the example version with the exact tag. A branch reference skips the build.

```sh
gh workflow run build-macos.yml --repo Joynik/DIYCat --ref 0.2.0
```

Keep the existing tag in place. If a run already exists, inspect that run before retrying.
