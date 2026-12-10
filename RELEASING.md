# Releasing @stepnote/core

Releases are published to npm by [the publish workflow](.github/workflows/publish.yml) when a
`v*` tag is pushed. It signs in with npm trusted publishing (OIDC), so there is no npm token
anywhere, and npm attaches a provenance statement to each version.

## One-time setup

Trusted publishing can only be set up for a package that is already on npm, so the very first
version is published by hand.

1. Publish the first version from a clean checkout of `main`, signed in as a member of the
   `stepnote` org (npm asks for your second factor):

   ```bash
   npm login
   ```

   ```bash
   npm ci && npm test && npm publish
   ```

2. Add the trusted publisher on npmjs.com, under **@stepnote/core → Settings → Trusted
   Publisher → GitHub Actions**:

   | Field               | Value         |
   | ------------------- | ------------- |
   | Organization or user | `stepnote-dev` |
   | Repository          | `stepnote-js` |
   | Workflow filename   | `publish.yml` |
   | Environment name    | `npm`         |
   | Allowed actions     | allow `npm publish` |

   Or from the command line, with npm 11.15 or later:

   ```bash
   npx npm@latest trust github @stepnote/core --repo stepnote-dev/stepnote-js --file publish.yml --env npm --allow-publish
   ```

3. A new trusted publisher expires unless it publishes within **2 days**: push the next
   version's tag (below) before then. If it lapses, delete it and add it again.

4. Once a release has gone out from the workflow, lock the package to it: **Settings →
   Publishing access → Require two-factor authentication and disallow tokens**. Trusted
   publishing keeps working; tokens stop.

## Each release

```bash
npm version 0.1.1
```

```bash
git push origin main v0.1.1
```

The workflow checks the tag against `package.json`, runs the type checks and tests, and
publishes. A prerelease version (`0.2.0-beta.1`) goes to the `next` dist-tag instead of
`latest`.
