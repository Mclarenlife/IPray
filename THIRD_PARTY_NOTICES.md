# Third-party notices

## MyIP

- Project: https://github.com/jason5ng32/MyIP
- Author: jason5ng32 and MyIP contributors
- Revision reviewed: `c1419a6bde3a42f8f1107b2ddf08364bd6a9a941`
- Retrieved: 2026-11-30
- License: GNU Affero General Public License v3.0 only (see LICENSE).
- Source reuse with unchanged logic (line endings/trailing whitespace normalized): `common/valid-ip.js` → `public/lib/valid-ip.js`; `frontend/utils/ip/parse-trace.js` → `public/lib/parse-trace.js`.
- Technical adaptation: `public/lib/network.js` adopts the multi-provider getips pattern, IP validation and Cloudflare trace parsing; IPRay adds whole-response deadlines and independent provider failure handling. Endpoint and UI code are implemented for this project.
- IPRay new/modified implementation dated 2026-11-30: dashboard UI, styles, provider orchestration, geolocation adapter/server, session history, charts, exports, WebRTC collector, security headers, tests, build and documentation.

IPRay is distributed as a whole under AGPL-3.0-only, without warranty. The running app links to `/source/ipray-source.tar.gz`, which the build regenerates from the actual preferred source files. Regenerate the archive after modifications.

## DM Sans

DM Sans (Latin regular font) is distributed under the SIL Open Font License 1.1. The complete original notice is in `public/fonts/OFL.txt`. Font file copied from the installed @fontsource/dm-sans package. No external font request is required.

## Artwork and icons

The IPRay logomark, abstract globe illustration, glass card and line icons were created specifically for this implementation. The globe is illustrative, not a geographic map. The supplied screenshot was used only as a visual reference; no screenshot assets or account identities were copied into the website.
