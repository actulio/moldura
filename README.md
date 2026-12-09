# Moldura

Turns an old iPad (e.g. the first iPad mini) into a digital photo frame. Two ways to run it:

- **iPad app (current setup):** a native app on a jailbroken iPad mini 1 (iOS 8.4.1). It shows photos stored on the iPad, with no server or network needed. Photos and settings are sent from the computer with `npm run ipad:sync` over SSH. Tap the screen, then **ⓘ**, for a how-to on the iPad itself.
- **Web version:** the same frame in Safari (iOS 9), fed live by the server on the home network.

Parts:

- **Frame** (`frame/`): ES5 slideshow for old WebKit: cross-fade, date and place overlay, schedule with a dim clock or black screen when off, adapts to orientation, tap controls.
- **Admin** (`/admin`, from your phone): login, collections, uploads, which collections play, schedule and settings (including iPad-app-only options: lock orientation, dim the backlight when off).
- **Server** (`server/`): Node + Fastify + SQLite + sharp. It pre-resizes photos for the iPad and turns GPS coordinates into place names offline (GeoNames). Home network only, admin login, secret frame key, upload checks, security headers.
- **iPad app** (`ipad/`): Theos project, a full-screen UIWebView that loads the frame from the app bundle. It keeps the screen on, hides the status bar, and controls brightness and orientation lock through a small JS ↔ native bridge.

```bash
npm install && npm run geo:setup && npm run build && npm start   # admin → http://<mac-ip>:8080/admin
npm run ipad:sync                                                 # send photos + settings to the iPad
npm run ipad:build                                                # rebuild the iPad app (.deb)
npm test
```

Setup guide: [docs/SETUP.md](docs/SETUP.md). Section 6 covers the iPad app: downgrade + jailbreak, SSH, toolchain, install, updating photos and troubleshooting. Design notes: [docs/ipad-app-plan.md](docs/ipad-app-plan.md). The toolchain (Theos, SDK, linker) and Legacy-iOS-Kit live in `../jailbreak-ipad/`.

Place data: GeoNames (CC BY 4.0).
