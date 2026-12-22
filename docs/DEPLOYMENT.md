# Deployment

BuildArtLab is a folder of static files behind nginx. There is no process to keep running, no database and no secret.

```
your computer                               server (CloudPanel, nginx)
─────────────                               ──────────────────────────
deploy/deploy.sh ── build, test, tar ─ssh─▶ /home/<site user>/htdocs/<domain>/
                                              releases/4f2562a9b609/   one folder per commit
                                              releases/…               the five newest are kept
                                              current ─▶ releases/…    what nginx serves
```

The site has a Linux user of its own that owns its folder and nothing else. Deploying uses that user. Only the one-time setup needs root.

## Put a new version live

```sh
git push
deploy/deploy.sh            # main; or a commit, tag or branch
```

It takes about two minutes, and does this:

1. Refuses a commit that is not on GitHub, so that what is live can always be found.
2. Takes a clean copy of that commit, installs the pinned packages, runs the type check, lint and unit tests, and builds. If anything fails it stops there, with the site untouched.
3. Uploads the build as a new release and compares every file's checksum.
4. Switches `current` to it in one step.
5. Asks the live site for everything a browser depends on (`deploy/verify.mjs`). If a check fails, the previous release comes back by itself.

People who have the app open are offered the new version and keep working in the old one until they accept. Their plans are not touched by an update.

## Go back

```sh
deploy/rollback.sh                  # lists the releases on the server
deploy/rollback.sh 4f2562a9b609     # switches to one
```

Takes a few seconds. Nothing is built or uploaded.

## Check the live site

```sh
node deploy/verify.mjs https://buildartlab.185-176-255-3.sslip.io
BASE_URL=https://buildartlab.185-176-255-3.sslip.io npx playwright test
```

## Set up a server

Needs a server with CloudPanel, root access by SSH key, and a domain that points to it (an `A` record; no `AAAA` unless the server has IPv6).

```sh
cp deploy/deploy.env.example deploy/deploy.env     # server, domain, site user
deploy/provision.sh
deploy/deploy.sh
```

`provision.sh` can be run again at any time, and has to be after a change in `deploy/site.mjs` or `deploy/nginx.mjs`. On the server it:

- copies the nginx sites and a dump of the panel's database to `/root/backups/buildartlab-<time>`;
- creates the CloudPanel site and its user, with a random password that is thrown away: the user signs in by key only;
- writes the nginx configuration, tests it before reloading, and puts the old one back if nginx refuses it;
- gets a Let's Encrypt certificate, which CloudPanel renews by itself;
- compares the answer and the certificate of every other site on the server before and after, and says so if anything changed.

It changes nothing that belongs to another site, and no shared nginx file.

### Headers, caching and file types

`deploy/site.mjs` is the only place where they are written. The local server (`npm run serve`), the browser tests, the nginx configuration and `verify.mjs` all read it, so what is tested is what is deployed.

| Path | Caching | Why |
| --- | --- | --- |
| `/assets/`, `/vendor/` | One year, immutable | The address changes with the contents |
| `/icons/` | One day | |
| Everything else, with `/` and `/sw.js` | Asked for every time | A new version has to be noticed |

`.wasm` is served as `application/wasm`. The server's own list of file types doesn't have it, so the site brings its own.

## Move to another address

A browser keeps plans per address. **Plans saved at the old address do not appear at the new one**, and people have to import them again. Choose the final address before real use.

1. Point the new domain at the server.
2. In `deploy/deploy.env` set `DOMAIN`, and a new `SITE_USER`: a new address is a new site beside the old one.
3. `deploy/provision.sh`, then `deploy/deploy.sh`.
4. Keep the old address until everyone has moved.

`DOMAIN` is also what goes into the page's canonical address and shared-link picture.

## When something is wrong

The app reports failures to its own server as a code and a version, with no file names, no contents and no address of the sender:

```sh
ssh <site user>@<server> 'cut -d" " -f2,3 ~/logs/nginx/problems.log | sort | uniq -c | sort -rn'
```

The codes are listed in `src/domain/errors.ts`. Server errors are in `~/logs/nginx/error.log`.

## Remove it

Delete the site in CloudPanel. That removes its user, its files, its configuration and its certificate.
