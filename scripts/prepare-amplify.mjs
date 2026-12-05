import { readFile, writeFile, readdir } from "node:fs/promises";
import { resolve, join, relative } from "node:path";
import { pathToFileURL } from "node:url";

// Only explicitly approved settings enter the private compute bundle.
const runtimeKeys = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "LOVABLE_API_KEY",
  "FIRECRAWL_API_KEY",
  "LOVABLE_CRON_SECRET",
  "LOVABLE_CRON_SECRET_PREVIOUS",
];
const privateKeys = runtimeKeys.filter(
  (key) => key !== "SUPABASE_URL" && key !== "SUPABASE_PUBLISHABLE_KEY",
);

async function scanStatic(directory, secrets) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Static output must not contain symlinks.");
    if (entry.isDirectory()) await scanStatic(path, secrets);
    else {
      const content = await readFile(path);
      if (secrets.some((value) => content.includes(Buffer.from(value)))) {
        throw new Error("A private credential was found in public output; deployment stopped.");
      }
    }
  }
}

export async function prepareAmplify(root, env) {
  const output = resolve(root, ".amplify-hosting");
  const manifest = JSON.parse(await readFile(join(output, "deploy-manifest.json"), "utf8"));
  const compute = manifest.computeResources?.find((resource) => resource.name === "default");
  if (
    manifest.version !== 1 ||
    compute?.runtime !== "nodejs22.x" ||
    compute.entrypoint !== "server.js"
  ) {
    throw new Error("Expected the AWS Amplify SSR adapter with a Node.js 22 compute entry.");
  }
  if (
    !manifest.routes?.some(
      (route) =>
        route.path === "/*" && route.target?.kind === "Compute" && route.target.src === "default",
    )
  ) {
    throw new Error(
      "Page and API requests must reach SSR compute, not a static index.html rewrite.",
    );
  }

  const settings = {};
  for (const key of runtimeKeys) {
    const value = env[key] || (key.startsWith("SUPABASE_") ? env[`VITE_${key}`] : undefined);
    if (value) settings[key] = value;
  }
  if (!settings["SUPABASE_URL"] || !settings["SUPABASE_PUBLISHABLE_KEY"]) {
    throw new Error(
      "Configure the public backend URL and publishable key in Amplify before deploying.",
    );
  }
  const secretValues = privateKeys.map((key) => settings[key]).filter(Boolean);
  await scanStatic(join(output, "static"), secretValues);

  const serverDir = join(output, "compute/default");
  await readFile(join(serverDir, "index.mjs"));
  await writeFile(join(serverDir, "runtime-env.json"), JSON.stringify(settings), { mode: 0o600 });
  await writeFile(
    join(serverDir, "server.js"),
    `import("node:fs/promises").then(async ({ readFile }) => {
  const path = await import("node:path");
  if (!process.argv[1]) throw new Error("Missing server entry path.");
  const settings = JSON.parse(await readFile(path.join(path.dirname(path.resolve(process.argv[1])), "runtime-env.json"), "utf8"));
  for (const [key, value] of Object.entries(settings)) process.env[key] ??= value;
  await import("./index.mjs");
}).catch(() => {
  console.error("Unable to initialise the server configuration.");
  process.exitCode = 1;
});
`,
  );
  // Prevent accidentally committing a bundle containing private runtime settings.
  await writeFile(join(output, ".gitignore"), "*\n");
  return { output: relative(root, output), configuredKeys: Object.keys(settings) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await prepareAmplify(process.cwd(), process.env);
  console.log(`Validated ${result.output}: SSR compute and static assets are ready.`);
}
