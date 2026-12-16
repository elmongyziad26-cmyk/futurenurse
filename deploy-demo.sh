#!/usr/bin/env bash
# Publish the development build to https://elmongyziad26-cmyk.github.io/futurenurse/demo/
# The live site at /futurenurse/ is not touched: this only adds a "demo" folder on gh-pages.
# Needs GITHUB_TOKEN in the environment: a fine-grained token with Contents read+write on the
# elmongyziad26-cmyk/futurenurse repository.
set -euo pipefail
cd "$(dirname "$0")"
: "${GITHUB_TOKEN:?set GITHUB_TOKEN first}"
REMOTE="https://github.com/elmongyziad26-cmyk/futurenurse.git"
npx vite build --base=/futurenurse/demo/ --outDir dist-demo
work="$(mktemp -d)"
git clone --depth 1 --branch gh-pages "$REMOTE" "$work/pages"
rm -rf "$work/pages/demo"
cp -r dist-demo "$work/pages/demo"
# one 404 page at the site root rescues any in-app address typed without its # part,
# for the live site and for /demo alike
cp public/404.html "$work/pages/404.html"
cd "$work/pages"
git -c user.name="Future Nurse" -c user.email="noreply@example.com" add -A demo 404.html
git -c user.name="Future Nurse" -c user.email="noreply@example.com" commit -m "Development demo build"
git push "https://x-access-token:${GITHUB_TOKEN}@github.com/elmongyziad26-cmyk/futurenurse.git" HEAD:gh-pages
echo "published: https://elmongyziad26-cmyk.github.io/futurenurse/demo/"
