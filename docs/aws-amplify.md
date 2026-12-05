# Deploy ABILITY360 to AWS Amplify Hosting

## What this configuration does

`amplify.yml` installs the pinned Bun version, builds with Nitro's `aws-amplify`
SSR preset, and publishes `.amplify-hosting`. The bundle includes static assets,
a Node.js 22 server and a deployment manifest. Page requests, server functions
and API requests reach the server rather than an `index.html` fallback.

This is hosting preparation, not a completed AWS deployment or an authentication,
database, AI or storage migration. Existing provider libraries and protocols remain
where they are necessary to keep the product working. Removing a provider's name
does not determine hackathon eligibility: check the official rules, especially
pre-existing work, required tooling, category and submission requirements.

## 1. Connect your repository

1. Open AWS Amplify Hosting in your AWS account.
2. Connect the GitHub repository and select the branch containing `amplify.yml`.
3. Use an SSR-capable app (`WEB_COMPUTE`), not static-only `WEB` hosting.
4. Use the repository build specification. Output directory: `.amplify-hosting`.
5. Configure a least-privilege compute service role if AWS asks for one.
6. Do **not** add a catch-all rewrite to `/index.html`; Nitro supplies the routing
   manifest for both pages and API endpoints.

## 2. Configure connection settings

Set these public values in Amplify's environment-variable settings:

| Name                            | Purpose                                                                            |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | Existing backend's public URL                                                      |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Existing backend's publishable browser key                                         |
| `SUPABASE_URL`                  | Same URL for server requests; defaults to its VITE alias when packaging            |
| `SUPABASE_PUBLISHABLE_KEY`      | Same publishable key for authenticated server requests; defaults to its VITE alias |

These environment-variable names match the code's existing backend integration;
they do not migrate it to AWS. Supply your real configured public values, not
placeholders. Never put private keys in variables starting with `VITE_`.

The preparation script allowlists server settings and places them in
`compute/default/runtime-env.json`, never under `static`. It stops if an
allowlisted private credential appears in public assets. Treat the entire compute
artifact as confidential; restrict build-artifact and application-management
access. Do not upload deployment bundles to public repositories or share them.
The script does not print credential values.

Privileged features need independently configured server credentials. Managed
database admin credentials are not available for export from the current Cloud
environment, and hosting configuration alone cannot supply them. Likewise, existing
managed AI access is not guaranteed to work from AWS: Sathi and AI workflows need
an independently verified provider connection before being claimed as operational.
Do not invent credentials or copy private keys out of logs.

## 3. Configure sign-in redirects

After Amplify assigns your HTTPS domain, add it to the existing authentication
service's allowed site and redirect URLs. Verify Google sign-in callbacks and
email-confirmation links return to the AWS domain, including a shared opportunity
return path. Never send users directly to protected pages as the OAuth callback.

## 4. Deploy and test

Choose **Save and deploy** in AWS. Confirm the build logs show the preparation
script passing, then open the assigned HTTPS URL.

Check:

- Home, resources, roles and opportunity pages load on direct refresh.
- Sign-up, confirmation, sign-in and sign-out work on the AWS domain.
- A shared opportunity returns to the same listing after authentication.
- A student can save/apply, then see their own application again.
- An employer sees only their own vacancies, applicants and messages.
- Private uploads and PWD verification retain restricted access.
- Sathi chat can authenticate and read actual permitted data, if AI is configured.
- Sitemap URLs, canonical URLs and public share fallbacks use the intended primary
  domain before you submit the AWS deployment. They currently reference the existing
  public site; do not replace them with a made-up AWS hostname.

**Voice limitation:** the current `/api/live` implementation uses a Worker-specific
WebSocket relay. It is not supported by this Amplify compute adapter and needs a
separate supported relay and secure origin configuration. Text chat and read-aloud
are separate features; do not claim live calls were verified on AWS.

The scheduled crawler also needs an AWS scheduler calling an authenticated endpoint
or another supported scheduling arrangement; this configuration does not create one.

## Local configuration checks

```sh
node --test scripts/prepare-amplify.test.mjs
```

These tests validate the deployment contract, environment allowlist, credential
isolation and runtime bootstrap; they do not replace a real AWS deployment check.

## Hackathon submission

Use **Social Good** if permitted by the official rules, focusing on accessible
college-to-career opportunities for students with disabilities. Record only actual
AWS services used and workflows verified. Install any required Agent Toolkit skill
using the official instructions; this repository change does not install or prove
use of that toolkit. No article is generated by this change.

Reference: [AWS Amplify Hosting deployment specification](https://docs.aws.amazon.com/amplify/latest/userguide/ssr-deployment-specification.html).
