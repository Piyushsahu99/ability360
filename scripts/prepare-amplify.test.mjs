import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { prepareAmplify } from "./prepare-amplify.mjs";

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "ability360-amplify-"));
  const output = join(root, ".amplify-hosting");
  await mkdir(join(output, "compute/default"), { recursive: true });
  await mkdir(join(output, "static"));
  await writeFile(join(output, "compute/default/index.mjs"), "export {};\n");
  const manifest = {
    version: 1,
    computeResources: [{ name: "default", runtime: "nodejs22.x", entrypoint: "server.js" }],
    routes: [{ path: "/*", target: { kind: "Compute", src: "default" } }],
  };
  await writeFile(join(output, "deploy-manifest.json"), JSON.stringify(manifest));
  try {
    await run(root, output, manifest);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const publicEnv = {
  VITE_SUPABASE_URL: "https://backend.example.test",
  VITE_SUPABASE_PUBLISHABLE_KEY: "publishable-test-value",
};

test("runtime configuration is allowlisted and stored only in compute", async () => {
  await fixture(async (root, output) => {
    await prepareAmplify(root, {
      ...publicEnv,
      FIRECRAWL_API_KEY: "private-test-token",
      UNRELATED_SECRET: "exclude-me",
    });
    const settings = JSON.parse(
      await readFile(join(output, "compute/default/runtime-env.json"), "utf8"),
    );
    assert.equal(settings.SUPABASE_URL, "https://backend.example.test");
    assert.equal(settings.FIRECRAWL_API_KEY, "private-test-token");
    assert.equal(settings.UNRELATED_SECRET, undefined);
    assert.equal(await readFile(join(output, ".gitignore"), "utf8"), "*\n");
  });
});

test("static-site fallback cannot replace the app's server", async () => {
  await fixture(async (root, output, manifest) => {
    manifest.routes = [{ path: "/*", target: { kind: "Static", src: "default" } }];
    await writeFile(join(output, "deploy-manifest.json"), JSON.stringify(manifest));
    await assert.rejects(prepareAmplify(root, publicEnv), /must reach SSR compute/);
  });
});

test("private credentials in public assets stop deployment", async () => {
  await fixture(async (root, output) => {
    await writeFile(join(output, "static/app.js"), "accidental-private-test-token");
    await assert.rejects(
      prepareAmplify(root, { ...publicEnv, FIRECRAWL_API_KEY: "accidental-private-test-token" }),
      /private credential/,
    );
  });
});

test("missing public backend settings stop deployment", async () => {
  await fixture(async (root) => {
    await assert.rejects(prepareAmplify(root, {}), /public backend URL/);
  });
});

test("Node starts compute with the packaged runtime settings before importing the app", async () => {
  await fixture(async (root, output) => {
    const serverDir = join(output, "compute/default");
    await writeFile(
      join(serverDir, "index.mjs"),
      `
      import { writeFileSync } from "node:fs";
      writeFileSync(new URL("./observed.json", import.meta.url), JSON.stringify({ url: process.env.SUPABASE_URL }));
    `,
    );
    await prepareAmplify(root, publicEnv);
    execFileSync(process.execPath, [join(serverDir, "server.js")], {
      cwd: root,
      env: { PATH: process.env.PATH },
      stdio: "pipe",
    });
    const observed = JSON.parse(await readFile(join(serverDir, "observed.json"), "utf8"));
    assert.equal(observed.url, "https://backend.example.test");
  });
});
