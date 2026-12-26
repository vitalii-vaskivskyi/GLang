const { execFileSync, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { existsSync, readFileSync, renameSync, writeFileSync } = require("node:fs");
const path = require("node:path");

readFileSync(0);

const root = path.resolve(__dirname, "..");
const outputDirectory = path.join(root, "ChromeExtension", "local-build");
const stamp = path.join(outputDirectory, ".codex-build-inputs");

function readIfPresent(file) {
  try {
    return readFileSync(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

function extensionFingerprint() {
  const listed = execFileSync("git", [
    "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--",
    "ChromeExtension", "firestore.rules", "languages.js",
  ], { cwd: root, encoding: "utf8", windowsHide: true });
  const files = [...new Set(listed.split("\0"))].filter(Boolean).sort();
  const hash = createHash("sha256");
  for (const file of files) {
    if (/^ChromeExtension\/(?:node_modules\/|dist\/|local-build\/|[^/]+\.zip$)/i.test(file)) continue;
    const contents = readIfPresent(path.join(root, file));
    if (contents === null) continue;
    hash.update(JSON.stringify([file, contents.length]));
    hash.update(contents);
  }
  return hash.digest("hex");
}

function buildIfChanged() {
  const fingerprint = extensionFingerprint();
  if (readIfPresent(stamp)?.toString() === fingerprint && existsSync(path.join(outputDirectory, "manifest.json"))) return;

  const build = spawnSync("cmd.exe", ["/d", "/c", "ChromeExtension\\build-local.cmd"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  if (build.status !== 0) {
    const output = [build.stdout, build.stderr, build.error?.message].filter(Boolean).join("\n").trim();
    throw new Error(output || `Build exited with status ${build.status}.`);
  }
  // An edit during compilation must be picked up again on the next turn.
  if (extensionFingerprint() === fingerprint) {
    const pendingStamp = `${stamp}.${process.pid}.tmp`;
    writeFileSync(pendingStamp, fingerprint, "utf8");
    renameSync(pendingStamp, stamp);
  }
}

try {
  buildIfChanged();
  console.log("{}");
} catch (error) {
  console.log(JSON.stringify({ systemMessage: `GLang local build failed.\n${String(error.message).slice(-2200)}` }));
}
