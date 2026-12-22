#!/usr/bin/env bash
# Builds one commit and puts it live. When the site doesn't answer as it should
# afterwards, the previous release comes back by itself.
#
#   deploy/deploy.sh [commit, tag or branch]      default: main
source "$(dirname "$0")/common.sh"
KEEP=5
SHA="$(git rev-parse --verify "${1:-main}^{commit}")"
RELEASE="${SHA:0:12}"

# What is live must be findable in the repository.
git fetch --quiet origin || log "could not reach the repository, using what is known here"
[ -n "$(git branch -r --contains "$SHA")" ] || fail "$RELEASE is not pushed yet"
log "building $RELEASE: $(git log -1 --format=%s "$SHA")"

# From the commit itself, not from whatever is in the working folder.
mkdir "$WORK/source"
git archive "$SHA" | tar -x -C "$WORK/source"
# Every step reports its own failure: "set -e" does not count in a command that is followed by "||".
build() {
  cd "$WORK/source" || return 1
  npm ci --no-audit --no-fund --loglevel=error || return 1
  npm run --silent check > "$WORK/check.txt" 2>&1 &
  local checks=$!
  SOURCE_COMMIT="$SHA" SITE_URL="https://$DOMAIN" npm run --silent build || return 1
  wait "$checks" || { cat "$WORK/check.txt"; return 1; }
}
(build) > "$WORK/build.txt" 2>&1 || { tail -40 "$WORK/build.txt" >&2; fail "the build or its tests failed, nothing was changed"; }
(cd "$WORK/source/dist" && find . -type f -print0 | sort -z | xargs -0 shasum -a 256 > "$WORK/files.sha256" && mv "$WORK/files.sha256" .files.sha256)
COPYFILE_DISABLE=1 tar -C "$WORK/source/dist" -czf "$WORK/site.tgz" .
log "built, checked and packed: $(du -h "$WORK/site.tgz" | cut -f1 | tr -d ' ')"

connect "$SITE_USER"
PREVIOUS="$(live_release)"
"${SSH[@]}" "$SITE_USER@$SERVER" "set -e; cd ~/htdocs/$DOMAIN/releases; rm -rf $RELEASE.part; mkdir $RELEASE.part; tar -xzf - -C $RELEASE.part; cd $RELEASE.part; sha256sum --quiet -c .files.sha256; rm .files.sha256; cd ..; if [ -d $RELEASE ]; then rm -rf $RELEASE.old; mv $RELEASE $RELEASE.old; fi; mv $RELEASE.part $RELEASE; rm -rf $RELEASE.old" < "$WORK/site.tgz"
switch_to "$RELEASE"
log "live: $RELEASE (before: ${PREVIOUS:-nothing})"

if ! node deploy/verify.mjs "https://$DOMAIN" "$SHA"; then
  if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$RELEASE" ]; then switch_to "$PREVIOUS"; fail "the checks failed; $PREVIOUS is live again"; fi
  fail "the checks failed, and there is no earlier release to go back to"
fi

# Enough to go back to, without filling the disk. The live one always stays.
"${SSH[@]}" "$SITE_USER@$SERVER" "cd ~/htdocs/$DOMAIN/releases && ls -1t | grep -vx '$RELEASE' | tail -n +$KEEP | while read -r old; do rm -rf \"./\$old\"; done"
log "done: https://$DOMAIN"
