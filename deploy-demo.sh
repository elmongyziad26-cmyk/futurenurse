#!/usr/bin/env bash
# Publish two builds to gh-pages:
#   /futurenurse/demo/        the public site, built with no admin code at all
#   /futurenurse/<secret>/    the founder's site (folder name in owner-path.txt)
# The live site at /futurenurse/ is not touched.
# Needs GITHUB_TOKEN: fine-grained token with Contents read+write on elmongyziad26-cmyk/futurenurse.
set -euo pipefail
cd "$(dirname "$0")"
: "${GITHUB_TOKEN:?set GITHUB_TOKEN first}"
SECRET="$(cat owner-path.txt)"
REMOTE="https://github.com/elmongyziad26-cmyk/futurenurse.git"

npx vite build --base=/futurenurse/demo/ --outDir dist-demo
ADMIN_BUILD=1 npx vite build --base="/futurenurse/$SECRET/" --outDir dist-owner
# keep the founder build out of search engines
python3 - "$SECRET" <<'PY'
p = 'dist-owner/index.html'
s = open(p).read().replace('<head>', '<head>\n    <meta name="robots" content="noindex, nofollow" />', 1)
open(p, 'w').write(s)
PY

work="$(mktemp -d)"
git clone --depth 1 --branch gh-pages "$REMOTE" "$work/pages"
rm -rf "$work/pages/demo" "$work/pages/$SECRET"
cp -r dist-demo "$work/pages/demo"
cp -r dist-owner "$work/pages/$SECRET"
# a new service-worker version on every deploy, so no browser keeps an old copy of the app
BUILD_STAMP="$(date -u +%Y%m%d%H%M%S)"
python3 - "$work/pages/demo/sw.js" "$work/pages/$SECRET/sw.js" "$BUILD_STAMP" <<'PYEOF'
import sys
for path in sys.argv[1:3]:
    try:
        s = open(path).read().replace('__FN_BUILD__', sys.argv[3])
        open(path, 'w').write(s)
    except FileNotFoundError:
        pass
PYEOF
# one 404 page at the site root turns any in-app address typed without its # part
# into the matching screen, for the live site and for /demo alike
cp public/404.html "$work/pages/404.html"
# the root of the site is only a door: it sends people to /demo/ so there is one public
# address, and the old site that lived there is no longer reachable
cp public/root.html "$work/pages/index.html"
cd "$work/pages"
git -c user.name="Future Nurse" -c user.email="noreply@example.com" add -A demo "$SECRET" 404.html index.html
git -c user.name="Future Nurse" -c user.email="noreply@example.com" commit -m "Public site and founder site builds"
git push "https://x-access-token:${GITHUB_TOKEN}@github.com/elmongyziad26-cmyk/futurenurse.git" HEAD:gh-pages
echo "public:  https://elmongyziad26-cmyk.github.io/futurenurse/demo/"
echo "founder: https://elmongyziad26-cmyk.github.io/futurenurse/$SECRET/"
