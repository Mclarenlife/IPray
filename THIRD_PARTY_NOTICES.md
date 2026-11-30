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
- Additional 2026-11-30 reuse: `frontend/data/connectivity-defaults.js` and `connectivity-import-lists.js` copied into `public/data/`; Chinese import-list labels extracted from `frontend/locales/zh.json`; the associated favicon PNGs copied from `public/favicons/`. Brand icons identify their respective services and remain their owners' marks. The local favicon helper path was adjusted for subdirectory deployment.
- Additional adaptations: browser no-CORS connectivity protocol from `frontend/components/ConnectivityTest.vue`; STUN/ICE orchestration from `frontend/components/WebRtcTest.vue`; DNS protocols and IPv6 parser from `frontend/utils/dnsleaks/{ipapi,every1dns,myipstack,fastly}.js`; optional quality field mapping from `frontend/utils/ip/transform-ip-data.js`. Reimplemented in `public/lib/diagnostics.js`, `quality.js` and `features.js` with explicit unknown states and bounded timeouts.
- IPCheck.ing's quality scoring algorithm and native-IP database are not in the upstream open-source repository. IPRay does not claim to reproduce them. The former IPRay reference score was removed on 2026-12-01; IPAPI.is results now display only available attributes, with proxy, VPN and Tor shown separately.
- IPRay modifications dated 2026-12-01: MyIP-style default ten-round connectivity scheduling, configurable rounds/interval and persistent bounded sample history; compatible DNS identifiers and abort deadlines; automatic same-origin speed fallback; server-only IPAPI.is POST authentication and quota cooldown. Implemented in `public/lib/{connectivity,compat,diagnostics,features}.js` and `server.mjs` with regression tests.

IPRay is distributed as a whole under AGPL-3.0-only, without warranty. The running app links to `/source/ipray-source.tar.gz`, which the build regenerates from the actual preferred source files. Regenerate the archive after modifications.

## DM Sans

DM Sans (Latin regular font) is distributed under the SIL Open Font License 1.1. The complete original notice is in `public/fonts/OFL.txt`. Font file copied from the installed @fontsource/dm-sans package. No external font request is required.

## Artwork and icons

The IPRay logomark, cover illustration and line icons were created specifically for this implementation. The supplied screenshots were used only as visual references; no screenshot assets or account identities were copied into the website.

## Natural Earth

`public/data/land.geojson` is Natural Earth's 1:110m land geometry (`ne_110m_land.geojson`), retrieved 2026-11-30 from https://github.com/nvkelso/natural-earth-vector/tree/master/geojson . Natural Earth data is public domain: https://www.naturalearthdata.com/about/terms-of-use/ . The dashboard projects the land geometry and IP coordinates orthographically. IP location remains approximate.
