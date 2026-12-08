# Local signed macOS builds

This procedure produces local test builds. The update channel is not configured.
Run commands from the repository root on macOS with Xcode command-line tools,
Rust, pnpm and Node.js 24 installed.

## Credentials

Install a Developer ID Application certificate and its private key in the login
keychain. Confirm that the signing identity is available:

```sh
security find-identity -v -p codesigning
export APPLE_SIGNING_IDENTITY='Developer ID Application: <NAME> (<TEAM_ID>)'
```

Create a notarytool keychain profile once:

```sh
xcrun notarytool store-credentials kve-notary --apple-id <apple-id> --team-id <TEAM_ID>
```

Replace the placeholders. Enter the app-specific password at the interactive
prompt; never put it in the repository or shell history.

## Prepare and sign

Node SEA requires a single-architecture Node executable. A universal Node from
the installer can fail with `Multiple occurences of sentinel`. On Apple Silicon,
if `lipo -archs "$(command -v node)"` lists multiple architectures, put a thin
copy first on `PATH` for this shell:

```sh
thin_node_dir=$(mktemp -d)
lipo "$(command -v node)" -thin arm64 -output "$thin_node_dir/node"
chmod +x "$thin_node_dir/node"
export PATH="$thin_node_dir:$PATH"
```

Build the workspace, engine SEA and pinned media tools:

```sh
export TAURI_ENV_TARGET_TRIPLE=aarch64-apple-darwin
pnpm install --frozen-lockfile
pnpm -r build
pnpm --filter @scarlet/server build:sea -- --out "$PWD/apps/desktop/src-tauri/binaries/scarlet-engine-$TAURI_ENV_TARGET_TRIPLE"
node apps/desktop/scripts/fetch-ffmpeg.mjs --target "$TAURI_ENV_TARGET_TRIPLE"
node apps/desktop/scripts/fetch-chrome.mjs --target "$TAURI_ENV_TARGET_TRIPLE"
```

Prepare Whisper, the linking helper (`net`) and the platform-specific speaker GPU
runtime as in [the desktop build workflow](../.github/workflows/desktop-build.yml)
and its linked build-net action. Finish preparing these resources before signing
them; do not rebuild them between signing and bundling.

Sign resource libraries and native add-ons, then Chrome with its own entitlements.
Tauri signs the application and declared sidecars during the build:

```sh
find apps/desktop/src-tauri/binaries/{speaker-runtime,uhm-runtime,chrome-headless-shell} \
  -type f \( -name '*.dylib' -o -name '*.node' \) \
  -exec codesign --force --timestamp --options runtime --sign "$APPLE_SIGNING_IDENTITY" {} \;
chrome=apps/desktop/src-tauri/binaries/chrome-headless-shell/chrome-headless-shell
codesign --force --timestamp --options runtime \
  --entitlements apps/desktop/src-tauri/ChromeEntitlements.plist \
  --sign "$APPLE_SIGNING_IDENTITY" "$chrome"
codesign --verify --strict --verbose=2 "$chrome"
CI=true pnpm --filter @scarlet/desktop exec tauri build \
  --target "$TAURI_ENV_TARGET_TRIPLE" --bundles app,dmg
```

Check every command's exit status before continuing. Use `CI=true`, not `CI=1`:
the Tauri CLI rejects `1` for this boolean.

## Notarize and verify

With the default Cargo target directory, the output is under
`apps/desktop/src-tauri/target/$TAURI_ENV_TARGET_TRIPLE/release/bundle/`.
Adjust this path if `CARGO_TARGET_DIR` is set. Set `app` and `dmg` to the actual
application and disk image paths (quote paths containing spaces):

```sh
app='<bundle-directory>/macos/Kuble Video Editor.app'
dmg='<bundle-directory>/dmg/<installer>.dmg'
codesign --verify --deep --strict --verbose=2 "$app"
xcrun notarytool submit "$dmg" --keychain-profile kve-notary --wait
```

Record the submission ID. Continue only after its status is `Accepted`:

```sh
xcrun stapler staple "$dmg"
xcrun stapler staple "$app"
xcrun stapler validate "$dmg"
xcrun stapler validate "$app"
spctl -a -vv --type execute "$app"
spctl -a -vv --type open --context context:primary-signature "$dmg"
```

Both Gatekeeper assessments should report `source=Notarized Developer ID`.

## Troubleshooting

- Chrome's `resources` directory contains only the Google Docs reading-mode
  helper, which headless rendering does not need. On case-insensitive macOS it
  triggers codesign bundle detection and invalid signatures. The Chrome fetch
  script now removes it for macOS targets, including already verified downloads.
  The release signing script refuses to proceed if it is still present.
- If the network drops during `--wait`, check the existing submission instead of
  submitting again: `xcrun notarytool info <id> --keychain-profile kve-notary`.
- For an `Invalid` submission, read the details with
  `xcrun notarytool log <id> --keychain-profile kve-notary`.
- Intel/x64 builds require `rustup target add x86_64-apple-darwin`, an x64 Node
  executable (use `lipo -thin x86_64` for a universal executable), and x64 variants
  of every helper. Use `x86_64-apple-darwin` throughout and follow the workflow's
  Intel build environment; changing the Rust target alone is insufficient.
