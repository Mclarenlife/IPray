# Nginx subsite deployment

Live mount: `/ipray/`. The application uses relative asset/API/source links, so it can run at either the origin root or this subdirectory. The trailing slash is required and Nginx redirects `/ipray` to `/ipray/`.

1. Build the project with Node.js 22+ (`node scripts/build.mjs`). Copy the source and `dist/` together into an immutable release under `/opt/ipray/releases/`.
2. Create a dedicated unprivileged `ipray` service account. Runtime is an isolated official Node.js 24.22.3 distribution in `/opt/ipray/runtime/`; verify it against the vendor's published SHA256 before extracting. No global Node or existing application service needs replacement.
3. Point `/opt/ipray/current` at the new release. Install `ipray.service` into `/etc/systemd/system/`; optionally configure an IPAPI key through root-owned `/etc/ipray.env` with mode 0600. Never commit the file or include it in archives.
4. Insert `nginx-location.conf` inside the existing portfolio server block. Nginx strips `/ipray/` on upstream requests and overwrites `X-Real-IP` from its own socket address. The application honors this header only from a loopback peer with `TRUST_PROXY=loopback`; otherwise it uses the socket address. The service listens only on 127.0.0.1:19439.
5. Start the service, test the local upstream, run `nginx -t`, then reload Nginx. Preserve existing HTTP/HTTPS listeners and certificate renewal services.
6. Add `portfolio-project.json` to the host portfolio's project list, and copy `public/cover.webp` to `/covers/ipray-v1.webp`. The editable cover source is `design/cover.svg`.

The initial rollout uses a narrowly scoped portfolio bundle patch: verify the current bundle hash, insert only the new project data, issue a new content-hashed filename, then update HTML references and gzip copies. It does not rebuild or overwrite unrelated local portfolio changes. The corresponding authoring entry is also added to the local portfolio source.

Before rollout, back up the existing Nginx config, affected HTML/gzip files, original bundle, previous service configuration and current-release link. Keep original hashed assets available so existing sessions continue working. On failure restore the backup and prior release link, test Nginx, and reload.

## Source availability

The complete preferred source (including this deployment configuration and editable artwork) is shipped in `dist/source/ipray-source.tar.gz` and linked from the public UI. `LICENSE`, MyIP attribution and `THIRD_PARTY_NOTICES.md` must remain available. The original MyIP code remains AGPL-3.0-only; IPRay is distributed under the same license. Repository: https://github.com/Mclarenlife/IPray .

## Updating an installed instance

After tests pass, create an archive from the exact Git commit, transfer it and verify SHA256. Extract into a new `/opt/ipray/releases/<release>` directory, run the build and tests with the isolated Node runtime, then run `python3 deploy/update.py <new-absolute-release> <expected-current-absolute-release>`. The update script checks the current pointer, backs up Nginx and release metadata, switches the service and checks the app and existing subsites. Failure restores the prior release and Nginx configuration. It does not rewrite the portfolio bundle or covers.

The speed API has a separate Nginx location with 2 MB upload ceiling and buffering disabled. Do not increase the general IPRay body-size limit. The application independently caps per-request payload and per-client/global traffic. Tests go from the browser to the selected node; server fallback is explicitly labeled and does not impersonate Cloudflare measurements.

Optional IP quality service variables are `IPAPI_KEY`, or the pair `IPCHECKING_API_ENDPOINT` and `IPCHECKING_API_KEY`, in root-owned `/etc/ipray.env` mode 0600. The IPCheck.ing endpoint must be HTTPS. Restart `ipray` after editing the environment. Never place values in Git, a build archive or public files.
