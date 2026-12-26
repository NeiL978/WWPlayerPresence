import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vencord = resolve(process.argv[2] || "../Vencord");
const { build } = await import(pathToFileURL(resolve(vencord, "node_modules/esbuild/lib/main.js")).href);
process.chdir(root);
await build({ absWorkingDir: root, entryPoints: ["src/wwplayerPresence/native.ts"], outfile: "tests/.work/native.cjs", bundle: true, platform: "node", format: "cjs",
    alias: { "@main/utils/constants": resolve("tests/paths.ts"), electron: resolve("tests/electron-mock.ts") } });
const require = createRequire(import.meta.url);
const native = require("./.work/native.cjs");
const file = resolve("tests/.work/data/wwplayer-presence.json");
await mkdir(dirname(file), { recursive: true });
const oldKey = "a".repeat(32), newKey = "c".repeat(32), rejectedKey = "b".repeat(32);
await writeFile(file, JSON.stringify({ tmdb_api_key: oldKey }));
const originalFetch = globalThis.fetch;
let requestedKey;
globalThis.fetch = async url => {
    assert.equal(new URL(url).origin, "https://api.themoviedb.org");
    requestedKey = new URL(url).searchParams.get("api_key");
    return requestedKey === rejectedKey ? { ok: false, status: 401 } :
        { ok: true, status: 200, json: async () => ({ images: { secure_base_url: "https://image.tmdb.org/t/p/" } }) };
};
try {
    const state = await native.getCredentialStatus();
    assert.equal(state.configured, true);
    assert.ok(!JSON.stringify(state).includes(oldKey));
    const migrated = JSON.parse(await readFile(file, "utf8"));
    assert.equal(migrated.tmdb_api_key, undefined);
    assert.ok(migrated.encrypted_api_key);
    const before = await readFile(file, "utf8");
    assert.equal((await native.testApi(undefined, newKey)).ok, true);
    assert.equal(await readFile(file, "utf8"), before);
    assert.equal((await native.testApi(undefined, "")).ok, true);
    assert.equal(requestedKey, oldKey);
    assert.equal((await native.saveApiKey(undefined, rejectedKey)).ok, false);
    assert.equal(await readFile(file, "utf8"), before);
    assert.equal((await native.saveApiKey(undefined, newKey)).ok, true);
    await native.testApi(undefined, "");
    assert.equal(requestedKey, newKey);
    assert.equal((await native.saveApiKey(undefined, {})).ok, false);
    assert.equal((await native.testApi(undefined, "x".repeat(1000))).ok, false);
    globalThis.fetch = async () => { throw new Error("private-upstream-error"); };
    const failed = await native.testApi(undefined, newKey);
    assert.equal(failed.ok, false);
    assert.ok(!failed.message.includes("private-upstream-error"));
    globalThis.__storageUnavailable = true;
    assert.equal((await native.getCredentialStatus()).configured, false);
    globalThis.__storageUnavailable = false;
    assert.equal((await native.clearApiKey()).ok, true);
    assert.equal((await native.getCredentialStatus()).configured, false);
    assert.equal((await native.testApi(undefined, "")).ok, false);
    console.log("PASS: credential migration, isolated testing, failed-save preservation, replacement, validation, offline errors and removal");
} finally { globalThis.fetch = originalFetch; delete globalThis.__storageUnavailable; }
