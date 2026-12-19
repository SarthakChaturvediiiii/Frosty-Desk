# Frosty Desk

Snow, snowballs, a Christmas tree and a New Year countdown on your desktop.
A small offline Tauri app for Windows and Linux. No account, no internet needed.

## What it does
- Snow falls and settles on top of the taskbar and at the bottom of the screen.
- Move the cursor near the settled snow and snowballs form. Pick them up, throw them, stack them.
- Stack three balls and they turn into a snowman. Drop a snowman from high up and it breaks, and its snow falls back into the pile.
- A decorated tree you can slide left or right, and a New Year countdown.
- Tray icon: switch features on and off, enter a license key, buy a license, quit.

## License
The app runs free for 7 days. After that a license key is needed. Keys are signed offline with an
Ed25519 key; the app only contains the public key (`src/license.js`). The private key and the key
generator tool are NOT in this repository and must never be committed.

## Build installers (GitHub Actions)
1. Push this repository to GitHub.
2. Create and push a version tag:
   ```
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. The "Build Frosty Desk" workflow builds the Windows installer and the Linux AppImage and .deb,
   then publishes them to a GitHub Release with fixed names:
   - `FrostyDesk-Setup.exe`
   - `FrostyDesk.AppImage`
   - `FrostyDesk.deb`
4. The website links to `releases/latest/download/<name>`, so it always serves the newest release.

You can also run the workflow by hand from the Actions tab. That builds the files and keeps them as
run artifacts, without making a release.

## Develop
```
npm install
npm test
npm run dev
```
Requires Node, Rust and the Tauri system libraries (see https://v2.tauri.app/start/prerequisites/).

## Settings
- Payment page opened by "Buy a license": `BUY_URL` in `src-tauri/src/main.rs`.
- Look and behaviour: `src/config.js`.

Third-party: `src/vendor/nacl-fast.min.js` is TweetNaCl.js (public domain).
