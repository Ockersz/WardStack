# Releasing create-wardstack

Releases are published to npm by GitHub Actions ([.github/workflows/release.yml](../.github/workflows/release.yml)) when a version tag is pushed. Nobody publishes from a laptop, and the repository stores no npm token.

## How a release works

1. You push a tag such as `v0.2.0`.
2. The workflow runs every combination through the full gate, using the same jobs as every push to `main` (`combos.yml`). If one fails, nothing is published.
3. It checks that the tag matches `cli/package.json`, then runs the CLI typecheck and tests.
4. `npm publish --provenance` runs in `cli/`. `prepack` compiles `dist/` and copies `templates/` and `LICENSE` into the package. Provenance is asked for on the command line, not in `publishConfig`, so the first publish from a laptop (below) still works.
   - npm accepts a short-lived OIDC token from the workflow (**Trusted Publishing**), so no `NPM_TOKEN` secret exists.
   - npm attaches a **provenance attestation**. The package page on npmjs.com then shows which repository, workflow and commit built it, and `npm audit signatures` verifies it.
5. A tag with a suffix (`v0.3.0-beta.1`) is published on the `next` dist-tag, so `npx create-wardstack` keeps installing the latest stable version.

## One-time setup

Trusted publishing is configured on an existing package, so the very first version is published by hand.

1. **First publish (once, from a clean checkout of `main`):**

   ```bash
   npm login
   cd cli
   npm publish --access public
   ```

   `prepack` builds the package. This first version has no provenance; every later one does.

2. **Trusted publisher on npmjs.com:** go to the `create-wardstack` package settings, then **Trusted publishing**, then **GitHub Actions**, and enter:

   | Field | Value |
   |---|---|
   | Organization or user | `Ockersz` |
   | Repository | `WardStack` |
   | Workflow filename | `release.yml` |
   | Environment | `npm` |

3. **Optional, recommended:** in the same settings, choose **Require two-factor authentication and disallow tokens**. Once trusted publishing works, this blocks publishing with any stolen token.

4. **GitHub environment `npm`:** it is created automatically on the first run. In **Settings → Environments → npm** you can add required reviewers (someone approves each release) or restrict it to tags matching `v*`.

## Cutting a release

```bash
# on main, after CI is green
npm version 0.2.0 --workspace create-wardstack --no-git-tag-version
git commit -am "chore(release): 0.2.0"
git tag v0.2.0
git push origin main v0.2.0
```

Watch the **Release** workflow in the Actions tab. When it finishes:

- `npm view create-wardstack version` shows the new version;
- the npm page shows the provenance badge.

## If a release fails

- **The gate failed:** fix the cause on `main`. Then move the tag (`git tag -f v0.2.0 && git push -f origin v0.2.0`), or bump to the next patch version. Nothing was published.
- **Publish was refused (403 / "not a trusted publisher"):** check that the four values on npmjs.com match exactly. The workflow filename is case-sensitive, and the environment name must match too.
- **An npm version is published, then a problem is found:** publish a fixed patch version. `npm unpublish` is limited to 72 hours and breaks anyone who installed it; `npm deprecate create-wardstack@0.2.0 "use 0.2.1"` is the usual route.
