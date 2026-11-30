#!/bin/sh
set -eu

VERSION="__VERSION__"
REPOSITORY="Geeboh/canopy"
ACTION="${1:-install}"
case "$ACTION" in
  install|update|uninstall|open|status) ;;
  *) printf '%s\n' "Usage: install.sh [install|update|uninstall|open|status] [install options]. Fresh install auto-selects a private IPv4 and generates HTTPS identity; use install --loopback to opt out." >&2; exit 2 ;;
esac
if [ "$#" -gt 0 ]; then shift; fi

command -v tar >/dev/null 2>&1 || { printf '%s\n' 'Canopy requires tar.' >&2; exit 1; }
command -v sha256sum >/dev/null 2>&1 || { printf '%s\n' 'Canopy requires sha256sum.' >&2; exit 1; }
if command -v curl >/dev/null 2>&1; then
  download() { curl --fail --location --silent --show-error "$1" --output "$2"; }
elif command -v wget >/dev/null 2>&1; then
  download() { wget --quiet --output-document="$2" "$1"; }
else
  printf '%s\n' 'Canopy requires curl or wget.' >&2
  exit 1
fi

base="https://github.com/$REPOSITORY/releases/download/v$VERSION"
temporary=$(mktemp -d "${TMPDIR:-/tmp}/canopy-release.XXXXXX")
cleanup() { rm -rf "$temporary"; }
trap cleanup EXIT HUP INT TERM
archive="geeboh-canopy-$VERSION.tgz"
download "$base/$archive" "$temporary/$archive"
download "$base/$archive.sha256" "$temporary/$archive.sha256"
expected=$(awk -v file="$archive" '$2 == file || $2 == "*" file { print $1; exit }' "$temporary/$archive.sha256")
[ -n "$expected" ] || { printf '%s\n' 'Canopy release checksum is missing.' >&2; exit 1; }
printf '%s  %s\n' "$expected" "$temporary/$archive" | sha256sum --check --status - || { printf '%s\n' 'Canopy release checksum does not match.' >&2; exit 1; }
tar -xzf "$temporary/$archive" -C "$temporary"
release="$temporary/package/dist"
case "$ACTION" in
  install) node "$release/starter/src/cli.js" install "$@" ;;
  update) node "$release/starter/src/cli.js" update --release "$release" ;;
  uninstall|open|status) node "$release/starter/src/cli.js" "$ACTION" ;;
esac
