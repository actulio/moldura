# Moldura: native iPad app (jailbroken iPad mini 1). Inventory and plan

Status: **done** (2026-12-09). iPad downgraded to 8.4.1 + jailbroken, app installed and running, merged to main and pushed.

## Ledger

- [x] Step 0: downgrade 9.3.5 → 8.4.1 with Legacy-iOS-Kit (kDFU needed a temporary Carbon jailbreak first), jailbreak during restore
- [x] OpenSSH, key login (`ssh moldura-ipad`), root/mobile passwords changed
- [x] Toolchain: Theos + iPhoneOS10.3 SDK (patched libobjc stub) + cctools-port ld64, in `../jailbreak-ipad/`
- [x] Native app: UIWebView wrapper, screen always on, no status bar, JS ↔ native bridge
- [x] New settings: lock orientation, dim the backlight outside the hours
- [x] `npm run ipad:sync`: photos + settings over SSH (tar | ssh, atomic swap)
- [x] Off-hours clock: centered, large
- [x] ⓘ how-to screen on the iPad (admin link, sync, SSH, what never expires, password reset)
- [x] Admin: password-reset hint on the login page; settings page restyle (headings, spacing, separators)
- [x] Jailbreak survives a restart (untethered), checked by the user
- [x] Docs: README, SETUP section 6, this file

Sources read: README, docs/SETUP.md, frame/ (index.html, frame.css, src/main.ts, logic.ts, xhr.ts),
server/ (settings, routes, images, library), admin/ screen list, scripts/build-frame.mjs.
There is no separate feature ledger file in the repo: the inventory below comes from the code, README and the SETUP checklist.

## Main design decision

The frame becomes a native app that needs no network. The Mac (or later the Linux laptop) stays the
**library manager**: the existing admin page still handles collections, uploads, settings, EXIF and offline place names.
A new script, `npm run ipad:sync`, reads `data/moldura.db` directly (the server does not need to be running).
It takes the `display` and `blur` JPEGs of the enabled collections, plus a `state.json` in the same format
as `/api/frame/state`, and copies them to the iPad over SSH (tar piped through ssh, so rsync is not required on the iPad).

- The app bundle (`/Applications/Moldura.app`) holds the native shell and the ES5 web build.
- Photos live in `/var/mobile/Media/Moldura/` (`state.json`, `display/`, `blur/`), so updating photos never needs a new .deb.
  This folder is also reachable over USB (AFC), not only SSH.
- The sync writes to a staging folder, then swaps it in with `mv`. The app re-reads `state.json` every 60 s and whenever it comes back to the foreground.
  When the version changes, the slideshow updates, just as it does with the server today.

## Inventory

### a) Works as-is in an iOS 8 UIWebView
The frame is already ES5 for Safari 9, with no fetch, Promise, modules or localStorage, and it uses `-webkit-` transitions and gradients.
- Cross-fade slideshow (two stacked layers, CSS opacity transition)
- Blurred fill behind photos that don't fit the screen (`background-size: cover/contain`)
- Date and place overlay; overlay on/off; overlay sizes small to xlarge
- Schedule (on/off times), off screen as dim drifting clock or black screen
- Seconds per photo
- Shuffle picker with orientation modes all/prefer/only, and keeping the photo on rotation
- Tap controls prev/pause/next, paused badge, auto-hide
- History of 50 photos for prev/next; frame language pt/en
- Note: UIWebView has no JIT, which is fine for this small amount of JS.

### b) Needs small changes
- **Data source:** `poll()` reads `state.json` from the photos folder instead of `/api/frame/state`. Image URLs become local file URLs.
- **Frame key / `?k=`:** removed. The "no key / invalid link" messages become "No photos yet: run `npm run ipad:sync`".
- **Server-down handling / `lastPollOk`:** simplified (there is no server). Unreadable image files are still skipped.
- **Daily reload** (memory hygiene): kept, but it reloads the page from the bundle with no reachability check.
- **`?debug=1` panel:** the native shell passes `debug` into the page (`ipad:sync --debug`), since there is no URL bar.
- **Asset paths:** `/frame.css` and `/frame.js` become relative paths. `build-frame.mjs` gets an `--ipad` output.
- **Date and place text:** already pre-formatted by the server code. The sync script reuses `formatDate` and `formatPlace`.

### c) Native code (Objective-C, small JS-to-native bridge through a `moldura://` URL that the app intercepts)
- **Screen always on:** `idleTimerDisabled = YES` (always, not optional).
- **No status bar:** Info.plist plus `prefersStatusBarHidden`.
- **Brightness in off hours (new):** JS calls `moldura://brightness?v=…`. The app dims to about 0 for "black" and low for "clock", then restores the brightness when photos start.
- **Orientation lock (new, optional setting `lockOrientation: none|portrait|landscape`):** the app's `supportedInterfaceOrientations` follows the setting, so you no longer need the iPad's rotation lock.
- **Settings persistence:** comes as a file (`state.json`) written by the sync. The app needs no write path and no localStorage.
- **Reload on foreground** and after the sync's swap, using `applicationDidBecomeActive`.

### d) Can't run on the iPad, with alternatives
- **Admin page and server** (Node, Fastify, sharp, SQLite) can't run on iOS 8 armv7. They stay on the Mac or Linux laptop, and the sync pushes the results.
- **"Changes appear within ~1 min" from the phone:** changes now appear after `ipad:sync`. Later, a cron job or the systemd timer on the Linux laptop could run the sync every few minutes.
- **Frame link, key regeneration and QR code:** not needed. They stay in the admin page for the web version.
- **keepOriginals, uploads, collections, login, password reset:** server-side only and unchanged. Only the resized copies go to the iPad.
- **Auto-start after reboot or crash:** not built in. Use Guided Access (still works), or optionally the `open` package plus a LaunchDaemon later.

## Step 0: downgrade and jailbreak the iPad (done by the user, with a guide)
The iPad is on iOS 9.3.5 today. Jailbreaks for 32-bit 9.3.5 (Phœnix, openpwnage) are semi-untethered:
after every reboot you open an app to jailbreak again, and the app's free signature expires every 7 days.
That doesn't suit a photo frame.
The iPad mini 1 (A5) can still be downgraded to **iOS 8.4.1** without saved blobs, because Apple keeps signing its OTA build.
On 8.4.1 there is an **untethered** jailbreak.
- Tool: **Legacy-iOS-Kit** (open source; runs on macOS) → "Restore/Downgrade" → 8.4.1. It can jailbreak during the restore.
- **Erases the iPad.** Then: Cydia → OpenSSH, AppSync Unified (and change the root/mobile passwords from `alpine`).
- Verify before downgrading: Legacy-iOS-Kit shows whether 8.4.1 is still signed, and which jailbreak it installs.
- The app targets iOS 8.0+, so it also runs on 9.3.5 if the downgrade isn't possible.

## Toolchain status on this Mac
- **Xcode is not installed.** Only Command Line Tools (macOS SDK 15.5) are present. There is no iOS SDK.
- Homebrew clang 21 is present (its ARM backend can compile for `armv7-apple-ios8.0`).
- Apple's current linker (ld-prime) no longer links armv7, so a separate linker is needed.
- Missing: Theos, ldid, dpkg (`dpkg-deb`), GNU make 4 (`/usr/bin/make` is 3.81, which Theos rejects).

Setup plan:
1. `brew install ldid dpkg make xz`, then clone Theos to `~/theos`.
2. Add an old iOS SDK with armv7 stubs (theos/sdks `iPhoneOS10.3.sdk`) and use deployment target 8.0.
3. Linker: first try LLVM's ready-made `ld64.lld` (`brew install lld`; no compiling).
   If its armv7 output is broken, compile Apple's open-source `ld64` from **cctools-port**, which still supports armv7 (a few minutes, one time).
4. Check the binary with `otool`: armv7 only, `LC_VERSION_MIN_IPHONEOS 8.0`, and an ldid signature.

## Package and install
- `.deb` (`com.actulio.moldura`) installs `/Applications/Moldura.app`. Its `postinst` runs `uicache`.
  It also creates `/var/mobile/Media/Moldura` (owned by mobile).
- Install: `scp` the .deb, then `ssh root@ipad 'dpkg -i … && su mobile -c uicache'`, using the ssh-rsa options.
  If the iPad's old OpenSSH also needs it, add `-o KexAlgorithms=+diffie-hellman-group14-sha1`.
- A `~/.ssh/config` host entry (`Host moldura-ipad`) keeps those options in one place for both install and sync.
- Docs: add an "iPad app" section to SETUP.md (pt + en) and an on-device checklist.
