# Static asset caching (#433)

Production builds enumerate actual image/font files in `public` and install exact
path header rules. New files are discovered on the next build. Symlinks, documents,
JSON and application routes are excluded. Do not put private uploads in `public`.

| Resource                                                      | Browser policy                         | Update mechanism                                                                                    |
| ------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `/_next/static/` hashed CSS/JS/media                          | Next.js: one year, immutable           | Build creates new content URLs                                                                      |
| Public brand, season, archive, mascot, theme images and fonts | `public, max-age=300, must-revalidate` | Same URL revalidates after at most five minutes; rename and update references for immediate rollout |
| `/api/osu-images/{avatar,cover,list}/<id>` fresh images       | Up to five minutes                     | Shared caches can keep a fresh response for up to two hours, bounded by the stored image's expiry    |
| HTML, OAuth, other API, private media/downloads                | Existing application policy            | Check publication and personalization before proposing shared caching                               |
| `a.ppy.sh`, `assets.ppy.sh`                                   | Third-party response policy            | Outside this application's control                                                                  |

Five minutes bounds stale original-path assets while avoiding transfers and
validation round trips during normal navigation/revisits within that window.
After expiry Next.js's static server supplies ETag/Last-Modified and can respond
304 without retransmitting the file. This is intentionally not an immutable
policy. A version query works only if every reference changes with the bytes;
a new filename is preferable for an immediate update. Do not replace a file and
expect an already fresh URL to update instantly. Development does not install
these cache rules; remote mode retains its existing no-store behavior.

The previous public default was `public, max-age=0`: it allowed storage and 304
validation but no freshness window. That can cause repeated validation, not
necessarily repeated full downloads. Framework hashed files were already cached.
This diagnosis concerns local production builds; it is not a measurement of the
live site's current configuration.

## Public osu! image proxy (#2155)

The image URL identifies a public osu! avatar or one of two beatmap cover sizes.
The server fetches the official URL without credentials, checks the image format,
and generates an ETag from the bytes. Ordinary browser sessions receive the same
image as an anonymous request. The route serves the original image format for
every `Accept` value. It supplies the same freshness policy on
200 and 304. HEAD has the same headers as GET and an empty body.

Fresh origin images receive `public, max-age=300, s-maxage=7200, must-revalidate`
at most. Both durations shrink to the whole seconds remaining in the saved
image policy. The existing upstream cache-busting request is still used to fetch
replacement bytes. A transient upstream failure can return previously saved
bytes with `no-store`. Once osu! returns 404 or 410, the origin drops the saved
image for that URL and responds 404 with `no-store`. Fallback redirects, errors,
invalid paths handled by the route, query requests and account preview also use
`no-store`. Protected team avatars keep `private, no-store` on success.

### Cloudflare staging and rollback

Create an **Eligible for cache** rule on the staging hostname for GET and HEAD,
with an empty query string. Match the three image paths and exclude Authorization
and account preview requests. For a plan with regex support, use this expression
with the real staging hostname substituted.

```text
(http.host eq "staging.example.com"
 and http.request.method in {"GET" "HEAD"}
 and http.request.uri.path matches "^/api/osu-images/(avatar|cover|list)/[1-9][0-9]{0,9}$"
 and http.request.uri.query eq ""
 and not any(http.request.headers.names[*] eq "authorization")
 and not (http.cookie contains "__Host-oclr_account_preview="))
```

On plans without regex support, use exact `http.request.uri.path in {...}`
matches for the approved image URLs in the staging trial. Select **Use
cache-control header if present, bypass cache if not** for Edge TTL, and
**Respect origin** for Browser TTL. Check the effective rule ordering. Leave
status-code TTL overrides and stale serving disabled for these URLs. Keep the
variant and ID in the cache key, and exclude this route from image
transformation rules for the trial. See [Cloudflare Cache Rules settings](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/).

The admin image refresh and policy changes affect the origin immediately. To
invalidate an image before its previously advertised edge expiry, refresh its
origin category first and purge the exact affected canonical URLs in Cloudflare.
Purge both `/cover/<id>` and `/list/<id>` under `/api/osu-images` for a changed
beatmap set. For rollback, disable or bypass the image rule and purge the affected
URLs. An already cached browser response can remain fresh for its advertised
duration of at most five minutes. Use [purge by URL](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file/).

Before rollout, capture the dashboard's URL and cache-status breakdown, origin
GET headers and counts, transfer totals and 200/304 split in comparable traffic
windows. In staging, test a cold GET followed by a hit and growing `Age`, then
verify HEAD, `If-None-Match`, natural expiry, changed bytes and removal. Confirm
that query requests, Authorization, account preview, 307, 404 and 5xx cannot
populate or reuse the shared entry. Compare anonymous and test-account responses
and check that the team avatar, live results, Draft, OBS and unrevealed Pick’em
responses stay out of the shared cache. Record the origin and public headers
and `CF-Cache-Status` to verify edge hits.

A public GET sample on 2026-12-07 returned `DYNAMIC` and `no-store` for
`/api/osu-images/avatar/9755808` and `/api/tournaments`. `/branding/oclr-mark.svg`
returned `MISS` and `max-age=14400`, above the application's 300-second policy.
Trace the header from origin to edge to locate the override. Set Browser TTL to
**Respect origin** for the exact mutable asset paths and verify their external
TTL is at most 300 seconds before approving the staging rollout.

## Public API and page follow-up (#2155)

| Candidate | Current boundary |
| --- | --- |
| `/api/players` | Public participant projection with search, pagination and edition filters. A withdrawal or publication change can affect several query URLs. |
| `/api/players/[osuId]` | Optional edition filter. The local browser user's ID is passed to the profile reader. A shared endpoint would need a separate viewer-independent projection. |
| `/api/tournaments` and `/api/tournaments/[edition]` | Published editions with time-sensitive registration availability. |
| Edition awards and mappools | Publication-gated. Corrections or withdrawal would need an invalidation policy for the exact public URLs. |
| Edition bracket and matches | Publication-gated fixtures and results can change during a tournament. Historical responses would need a separate policy for corrections. |
| Team avatar | A single URL can serve a published avatar or require staff access. Successful responses use `private, no-store`. |

Any future shared API needs an anonymous projection, a precise cache key and a purge plan for
publication, withdrawal, update and deletion. The root layout reads the active
user and presentation preferences. Evaluate Wiki, Gallery and archives in a
separate change, with distinct HTML and RSC cache keys and tests for locale,
theme, Cookie, `Set-Cookie`, `Vary` and `_rsc` before enabling shared page caching.

## Existing separate Nginx host

Use [the complete conf.d example](examples/oclr-nginx.conf) inside the existing
`http {}` block. It is a site include, not a replacement of the host-wide
`nginx.conf`. Replace the example canonical hostname, app private address and
certificate paths. Keep the existing separate proxy/database topology.

`proxy_cache off` disables shared proxy caching; browsers still obey upstream
Cache-Control. `expires off` prevents inherited expires rules from replacing
that policy. Preserve Cache-Control, ETag, Last-Modified, Vary, CSP and Set-Cookie;
remove conflicting inherited `add_header Cache-Control`, `proxy_hide_header`,
`proxy_ignore_headers` and extension-based cache locations from the effective
vhost configuration. Do not enable a generic image/font/JS extension rule: private
API/download URLs can also end in those extensions. See the official
[Nginx proxy module](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).

On the Nginx host, an authorized operator must inspect `nginx -T` privately,
validate `sudo nginx -t`, and reload only after approval. Do not publish the
complete host configuration or logs, which may include secrets or OAuth queries.
This change does not operate production services.

## Verification and release checklist

Compare upstream and public HTTPS GET responses (HEAD alone does not establish
transfer savings). Representative paths: `/branding/oclr-mark.svg`,
`/oclr-s11-key-visual.webp`, `/archive/s7/key-visual.jpg`,
`/themes/prism-overture/prism-field-light.svg`,
`/fonts/quicksand-latin-variable.woff2`, and real hashed CSS/JS URLs from HTML.
Check Cache-Control, ETag, Last-Modified, Vary and security headers; repeat with
If-None-Match and If-Modified-Since and expect an unchanged file to return 304.

In desktop and mobile browsers, leave Disable cache **unchecked**, start a fresh
context, visit normally, navigate away and revisit in the same context. Record
request counts and encoded transfer bytes, distinguishing memory/disk cache (zero
transfer), 304 and full 200. Normal reload may deliberately revalidate; hard reload
and Disable cache are separate diagnostics. Include both appearances and locales;
verify private/no-store output and real multi-account login separately on staging.

Replace a mutable asset in an isolated copy: unchanged validator should yield 304;
after replacement the old validator must yield 200/new bytes. Check natural expiry
or use an explicitly revalidating request; for an immediate publication use a new
filename and verify new HTML/CSS references it. Never run this against live assets.

During deployment retain old hashed chunks for active tabs through the supported
release overlap window (on the app/asset host), and test an old open tab navigating
after switching releases plus new visitors loading the new build. The current
update script switches whole release directories; keeping the old directory alone
does not serve its old URLs from the new process. Browser freshness cannot fix a
missing uncached old chunk. This existing release-overlap limitation requires
staging evidence/asset retention before accepting the rollout criterion; this
patch does not claim seamless rolling deployment.

In a local switch from a build based on `d8f2ddc` to one based on `aac42dab`,
the new origin served its own hashed chunk with a one-year immutable policy.
A chunk present only in the previous build returned 404 from the new origin.
Staging still needs to verify origin-side retention and navigation in a tab
opened before the release switch.

See [local evidence](verification/issue-433/README.md) for performed checks and gaps.
