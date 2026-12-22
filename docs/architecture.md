# Kiwi Hops: architecture and operations

**Writing lives in GitHub. Reader feedback lives in Cloudflare D1.** A Git clone does not include comments, and a D1 backup does not include essays or notes.

| I want to… | Where to go |
| --- | --- |
| See visits and page views per article | Cloudflare → Web Analytics → `kiwihops.com` → Paths. Both languages share one path. |
| Write or moderate with one Google login | [Kiwi Hops Admin](https://admin.kiwihops.com/) → Write or Comments (publishing needs [GitHub setup](#private-editor-setup)) |
| Moderate if Google sign-in is unavailable or manage Waline itself | [Waline management](https://comments.kiwihops.com/ui/) → separate fallback administrator account |
| Find raw comments, likes or accounts | [Cloudflare dashboard](https://dash.cloudflare.com/) → Storage & databases → D1 → `kiwi-hops-waline` → Console or Studio |
| Inspect the running server and its logs | Cloudflare → Workers & Pages → `kiwi-hops-waline` (the Worker and database share a name) |
| Edit writing or recover a previous version | Git history of [essays](../_posts/) and [notes](../_notes/) |
| Check a failed site build | [Build and Deploy](https://github.com/totrit/blog/actions/workflows/pages-deploy.yml) → latest run |

```text
Author → admin.kiwihops.com → Cloudflare Access (Google) → kiwi-hops-writer
  Write    → GitHub Markdown and images → Actions / Jekyll → Pages (kiwihops.com)
  Comments → WALINE binding ────────────────────────────────────────┐
                                                                   ↓
Readers → comments.kiwihops.com/api/* → Waline Worker → DB → D1: kiwi-hops-waline
Fallback admin → comments.kiwihops.com/ui/ ────┘
```

Cloudflare proxies `kiwihops.com` to GitHub Pages using Full (strict) TLS. Pages serves static files, not a database or a comment server. The [layouts](../_layouts/), [includes](../_includes/) and [styles and scripts](../assets/journal/) are separate from the Markdown. The [feedback client](../assets/journal/feedback.js) calls Waline directly. A new comment does not trigger a site build; a new post does not redeploy the Worker.

## Public blog cache

The Cloudflare cache rule applies only to public pages and assets on `kiwihops.com`. It respects GitHub’s cache headers (normally 10 minutes). The admin and comments subdomains are outside the rule. To roll back the proxy, switch only the apex CNAME pointing to `totrit.github.io` to DNS only.

After a successful Pages deployment, the [workflow](../.github/workflows/pages-deploy.yml) purges only the `kiwihops.com` hostname, not browser caches or other hosts. In the GitHub `github-pages` environment, set the variable `CLOUDFLARE_ZONE_ID` to the zone ID and the secret `CLOUDFLARE_CACHE_PURGE_TOKEN` to a Cloudflare API token with only **Zone → Cache Purge → Purge** for `kiwihops.com`. Never use the global API key. If either setting is missing, the workflow warns and lets cached pages expire normally.

The [journal layout](../_layouts/journal.html) loads Cloudflare Web Analytics only in production using the public beacon token in the [live overlay](../_config.production.yml). This works without Cloudflare proxying. Keep automatic injection off while the manual snippet is installed to avoid double counting.

## Post a note from your phone

After [setup](#private-editor-setup), open [Kiwi Hops Admin](https://admin.kiwihops.com/) in your phone browser and add it to your home screen. Sign in with Google, choose **Write**, write or dictate a note, optionally attach up to four photos, each with its own description, and tap **Publish**. Auto selects Simplified Chinese for text containing Han characters, English otherwise. Use the selector to override it. No GitHub app is required.

The [editor](../tools/writer/public/) saves one draft (including the compressed photos) in this browser's local storage. It does not sync, and signing out does **not** clear the draft. Use **Discard** on a shared device. Clearing browser data can lose it. Only publish material you are happy to have in Git history.

The [publisher](../tools/writer/publish.js) creates `_notes/note-<id>.md` and any photos together on `main`: `assets/img/notes/note-<id>.jpg` for one photo, or `note-<id>-1.jpg`, `note-<id>-2.jpg` and so on for several. The journal shows a note's photos as small previews that open full size. The Sydney timestamp and language are in Markdown. The commit triggers the existing Pages push workflow. If the connection drops, retry the unchanged draft; its ID prevents duplicate commits. Once committed, check **Build and Deploy** rather than posting again. When editing a published note’s Markdown, keep the filename so its URL and discussion stay intact.

### Moderate comments

Open [Comments](https://admin.kiwihops.com/#comments) under the same Google login. Review **Pending**, **Approved** or **Spam**. Approve publishes a comment; moving it to pending or spam hides it. All three states are reversible. Refresh if another moderator has changed the comment. Switching tabs retains your note draft.

The [moderation API](../tools/writer/comments.js) uses the existing Waline database directly, not a second copy or a stored Waline password. It only updates `wl_Comment.status` and `updatedAt`, not accounts or likes. This bypasses Waline's optional notification hooks. Use the [native admin](https://comments.kiwihops.com/ui/) for other operations. Keep that login for recovery. Moderation does not require a GitHub token.

### Private editor setup

**Deployment record (17 December 2026):** `kiwi-hops-writer` serves both tabs on `admin.kiwihops.com`, its only custom domain. Cloudflare Access → Applications → **Kiwi Hops Admin** protects the entire host, including `/api/comments` and `/api/notes`. Google is the only login method and Instant Auth is enabled. The sole application policy, **Kiwi Hops author via Google**, requires both the exact author email and the Google provider. To confirm end-to-end sign-in, open the admin portal in a private browser window and check that the Comments tab loads under the author account.

Only the Worker secret `AUTHOR_EMAIL` was set. The blog launch and GitHub publishing are separate steps. Drafts saved on a different origin do not transfer automatically.

`oakdiary.cloudflareaccess.com` is the pre-existing account-wide Zero Trust team domain, not the website or the Worker address. The Access inventory showed only the Kiwi Hops application and no enrolled devices, but two tunnels, one healthy. Tunnel presence alone does not establish a dependency. Do not rename the team as part of an app deployment. A team rename requires reviewing other integrations, the Google client URLs and the Worker's `ACCESS_ISSUER` together.

1. Follow [Cloudflare's Google guide](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/google/). In Google Cloud, configure an External audience for a personal Gmail account and create a **Web application** OAuth client. Add the author as a test user if needed. Set the authorized JavaScript origin to `https://oakdiary.cloudflareaccess.com` and redirect URI to `https://oakdiary.cloudflareaccess.com/cdn-cgi/access/callback`. These are the Access team URLs, not the writer hostname.
2. In Cloudflare Zero Trust → Integrations → Identity providers, add **Google** (not Google Workspace), enter the client ID and secret directly there, save and test. Check any other apps that accept all identity providers. Never put the client secret in the repository, editor, or chat.
   To [rotate a client secret](https://support.google.com/cloud/answer/15549257), use **Add Secret** on the existing Google OAuth client. Update the existing Google provider in Cloudflare, save and run **Test**. Disable the old secret in Google, test again, then delete the disabled secret. No Worker deployment or callback URL change is needed.
3. For **Kiwi Hops Admin** only, disable accepting all providers, select **Google only** and enable **Instant Auth**. After testing the provider, replace the initial block policy with a single Allow policy: Include **Emails** = the exact author address stored in `AUTHOR_EMAIL`, Require **Login Methods** = Google. Do not allow an entire domain or one-time PIN. Verify the login before enabling publishing. The [Worker](../tools/writer/index.js) also verifies the signed Access assertion, issuer, application audience and email on every request. If recreating the app, update [the issuer and audience](../tools/writer/wrangler.toml) before redeploying.
4. Deploy the current writer code before enabling publishing. Create a dedicated expiring fine-grained GitHub token restricted to `totrit/blog`, with **Contents: Read and write**. The token must be allowed to write directly to `main`. Store it only as `GITHUB_TOKEN` under Cloudflare Workers & Pages → `kiwi-hops-writer` → Settings → Variables and Secrets → Secret. Do not reuse a CLI login or add this to the Waline Worker. Removing the token disables publishing.

For a static, local-only preview run `cd tools/writer`, `npm ci`, then `npm run preview` and open `http://127.0.0.1:4174/`. Publishing is disabled and comments are samples held in memory; reload to reset them. `npm run deploy` refreshes the shared branding and deploys **only** the private Worker. The production route has no `workers.dev` or preview URL. To suspend access, replace the application's author policy with **Block everyone** rather than removing the Access application.

## Find and back up feedback

The [Worker entry point](../tools/waline/index.js) wraps the upstream `@waline/worker` server. Our code controls registration, redirects and admin assets; Waline implements the API, accounts, moderation and database operations. [Wrangler configuration](../tools/waline/wrangler.toml) maps the custom domain and `DB` binding to the production database. Its schema comes from the pinned package’s migrations.

| D1 table | Contents |
| --- | --- |
| `wl_Comment` | Comment text, replies (`rid`, `pid`), entry path (`url`) and moderation status. Guest comments wait for approval. |
| `wl_Counter` | `reaction0` is the thumbs-up count per `url`. Browser storage remembers the local toggle, not a verified identity. |
| `wl_Users` | Waline accounts and roles, including the administrator. Private, not blog authorship. |
| `d1_migrations` | Applied database migrations. |

Use the D1 console for read-only checks like these. Match the **path including the trailing slash**, not the domain or `#feedback`. The journal and detail page share the same key. Renaming an entry requires a separate plan to migrate both comments and counters.

```sql
SELECT status, COUNT(*) AS total FROM wl_Comment GROUP BY status;
SELECT url, reaction0 AS likes FROM wl_Counter ORDER BY likes DESC;
SELECT id, insertedAt, status, comment FROM wl_Comment
WHERE url = '/posts/au-bond-dispute-hearing/' ORDER BY id DESC;
```

For a **private full export**, use Node 22+ and Wrangler signed in to the correct Cloudflare account. From the repo root:

```sh
cd tools/waline
npm ci
umask 077
npx wrangler d1 export kiwi-hops-waline --remote --output="$HOME/kiwi-hops-waline-$(date +%Y%m%d-%H%M%S).sql"
```

Keep the SQL outside Git and in encrypted storage. It contains account data and visitor IPs, even with region and user-agent display disabled. There is no scheduled export in this repo. For a recent mistake, check [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) for available recovery points. Export the current state before any restore; a database rewind affects all threads and accounts. Validate exported SQL in a separate database, never by importing over production.

## Deployment boundaries

- **Server:** The Worker was deployed and the first administrator registered on 17 December 2026. Registration is closed; the one-time local setup is retired. `JWT_TOKEN` is a Cloudflare Worker secret, not a Pages variable.
- **Upgrades:** Back up D1, review changes to the [locked dependencies](../tools/waline/package-lock.json) and test locally. From `tools/waline`, `npm run migrate` applies pending migrations to **remote D1**, then `npm run deploy` publishes the Worker. Rolling back Worker code does not undo schema changes.
- **Site:** [Pages](../.github/workflows/pages-deploy.yml) builds and checks Kiwi Hops with the [live overlay](../_config.production.yml), which enables Waline and removes `noindex` and the preview footer. Site changes pushed to `main` deploy automatically after checks pass. To rebuild manually, run **Build and Deploy** on `main`. To roll back, redeploy a known-good revision. Git changes do not redeploy Workers, migrate old Disqus threads or change D1.
- **Returning visitors:** The [retirement script](../sw.min.js) at the previous service worker URL clears only the old theme’s timestamped caches and unregisters itself. Kiwi Hops does not register a new offline worker.
- **Preview:** The [local preview](../README.md#local-preview) on port 4173 has feedback disabled by default. Set `WALINE_URL` only to a disposable test server. Never use the live overlay or production `WALINE_URL` for disposable tests.
