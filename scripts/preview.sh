#!/usr/bin/env bash
# Puts the saved changes on the free preview site, so the owner can try them on a phone before a paid deploy.
# The preview site is Netlify's branch deploy of the `preview` branch (0 credits; production deploys are 15).
# Saved commits carry [skip netlify], which stops Netlify from building them, so this pushes the current commit's
# files as one extra commit without that tag. Nothing on the production branch or main changes.
#   bash scripts/preview.sh
set -euo pipefail
git diff --quiet HEAD || { echo "Commit (save) your changes first."; exit 1; }
msg="Preview: $(git log -1 --format=%s | sed 's/ *\[skip netlify\]//')"
commit=$(git commit-tree "HEAD^{tree}" -p HEAD -m "$msg")
git push -f origin "$commit:refs/heads/preview"
echo "Pushed $(git rev-parse --short HEAD) to the preview branch. Netlify builds it in about a minute (free)."
