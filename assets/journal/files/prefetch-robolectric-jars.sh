#!/usr/bin/env bash
# Download Robolectric's Android framework jars (android-all-instrumented)
# before unit tests start, so test JVMs only ever read them.
#
# Usage:
#   prefetch-robolectric-jars.sh VERSION...
#   prefetch-robolectric-jars.sh 14-robolectric-10818077-i7 15-robolectric-12650502-i7
#
# To find the versions your tests use, run them once on your machine, then:
#   ls ~/.m2/repository/org/robolectric/android-all-instrumented/
#
# Environment:
#   MAVEN_REPO_LOCAL       where Robolectric looks for jars (default ~/.m2/repository).
#                          If you set -Dmaven.repo.local for tests, use the same path.
#   ROBOLECTRIC_MAVEN_URL  repository to download from (default Maven Central).
#
# A failed download only prints a warning: Robolectric will then download
# the jar during the tests, as it would without this script.

set -uo pipefail

repo_url="${ROBOLECTRIC_MAVEN_URL:-https://repo1.maven.org/maven2}"
local_repo="${MAVEN_REPO_LOCAL:-$HOME/.m2/repository}"
artifact="org/robolectric/android-all-instrumented"

if [ $# -eq 0 ]; then
  sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
  exit 2
fi

if command -v sha512sum >/dev/null; then
  sha512() { sha512sum "$1" | cut -d' ' -f1; }
else
  sha512() { shasum -a 512 "$1" | cut -d' ' -f1; }
fi

# True when the jar matches the checksum Maven Central publishes beside it.
verified() {
  local jar="$1" expected
  [ -s "$jar" ] && [ -s "$jar.sha512" ] || return 1
  expected="$(cut -d' ' -f1 <"$jar.sha512")"
  [ "$(sha512 "$jar")" = "$expected" ]
}

download() {
  curl --fail --silent --show-error --location --retry 5 --retry-all-errors \
    --output "$2" "$1"
}

failed=0
for version in "$@"; do
  name="android-all-instrumented-$version.jar"
  dir="$local_repo/$artifact/$version"
  jar="$dir/$name"
  url="$repo_url/$artifact/$version/$name"

  if verified "$jar"; then
    echo "Already have $version"
    continue
  fi

  echo "Fetching $version"
  mkdir -p "$dir"
  # Download beside the final path: on the same file system, mv is an atomic
  # rename, so the jar never exists half-written.
  part="$dir/.$name.$$.part"
  if download "$url" "$part" && download "$url.sha512" "$part.sha512" && verified "$part"; then
    mv -f "$part.sha512" "$jar.sha512"
    mv -f "$part" "$jar"
  else
    echo "WARNING: could not fetch $version; Robolectric will download it during the tests" >&2
    rm -f "$part" "$part.sha512"
    rmdir "$dir" 2>/dev/null
    failed=1
  fi
done

[ "$failed" -eq 0 ] && echo "All Robolectric jars are in $local_repo"
exit 0
