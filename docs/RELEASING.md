# Releasing (for whoever develops GBM Present)

Nobody pushes to the repository. Every change reaches the site as a `.gbmp` file the owner
installs in the console (/admin/ → Updates), the same as the church site and hymns site.

1. Work from `gbm-present-source.zip` (it has the git history and release tags).
2. Make the change. Test at 1366×768 (the media laptop) and with the projector window open.
3. Set the new version in **both** `js/app.js` (`VERSION`) and `sw.js` (`gbm-present-x.y.z`).
   The laptops only update when `sw.js` changes. Add any new app file to `FILES` in `sw.js`.
4. Commit, then `node tools/make-update.js --since v<last> --version <new> --title "…" --notes notes.md`
   and `git tag v<new>`.
5. Refresh `gbm-present-source.zip` (with `.git`) and hand over `dist/gbm-present-<new>.gbmp`.

A full install file (first install or repair): `node tools/make-update.js --full --version <ver>`.
Bibles: see README → Bibles.
