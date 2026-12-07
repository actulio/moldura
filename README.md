# Moldura

Turns an old iPad (iOS 9, e.g. the first iPad mini) into a digital photo frame, fed by a small server on the home network.

- **Frame** (`/?k=<key>`): ES5 slideshow for Safari 9: cross-fade, date and place overlay, schedule with a dim clock or black screen when off, adapts to orientation.
- **Admin** (`/admin`, from your phone): login, collections, uploads, which collections play, schedule and settings, frame link with QR code.
- **Server**: Node + Fastify + SQLite + sharp. It pre-resizes photos for the iPad and turns GPS coordinates into place names offline (GeoNames).
- Home network only, admin login, secret frame key, upload checks, security headers.

```bash
npm install && npm run geo:setup && npm run build && npm start   # → http://<ip>:8080/admin
npm test
```

Full setup (iPad, Linux server, security) in [docs/SETUP.md](docs/SETUP.md).

Place data: GeoNames (CC BY 4.0).
