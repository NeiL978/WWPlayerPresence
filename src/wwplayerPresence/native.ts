// SPDX-License-Identifier: GPL-3.0-or-later
import { execFile } from "child_process";
import type { IpcMainInvokeEvent } from "electron";
import { join } from "path";
import { promisify } from "util";
import { credentialState, readKey, storeKey, verifyKey } from "./credentials";

const run = promisify(execFile);
interface Metadata { name: string; year: string; kind: "tv" | "movie"; image?: string; url: string; }
interface Snapshot { title: string | null; metadata: Metadata | null; status: string; }
let cached: { title: string; expires: number; value: Metadata | null; } | undefined;
let pending: Promise<Snapshot> | undefined;
let credentialRevision = 0;

export function getCredentialStatus(_event: IpcMainInvokeEvent) { return credentialState(); }
export async function testApi(_event: IpcMainInvokeEvent, input: string) {
    if (typeof input !== "string" || input.length > 128) return { ok: false, message: "金鑰格式錯誤" };
    // An empty input tests the stored key without returning it to the renderer.
    let key: string | null = input.trim();
    if (!key) {
        try { key = await readKey(); } catch { key = null; }
    }
    if (!key) return { ok: false, message: "請先輸入或儲存 API Key" };
    return verifyKey(key);
}
export async function saveApiKey(_event: IpcMainInvokeEvent, input: string) {
    if (typeof input !== "string" || input.length > 128) return { ok: false, message: "金鑰格式錯誤" };
    const key = input.trim();
    const result = await verifyKey(key);
    if (!result.ok) return result;
    try {
        await storeKey(key);
        cached = undefined;
        credentialRevision++;
        return { ok: true, message: "認證成功，已加密儲存於本機" };
    } catch { return { ok: false, message: "無法加密儲存，原有金鑰未變更" }; }
}
export async function clearApiKey(_event: IpcMainInvokeEvent) {
    try {
        await storeKey(null);
        cached = undefined;
        credentialRevision++;
        return { ok: true, message: "已移除本機金鑰，將只顯示片名" };
    } catch { return { ok: false, message: "無法移除本機金鑰，請稍後重試" }; }
}

function normalize(s: string) { return s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""); }
async function lookup(title: string): Promise<Metadata | null> {
    if (cached?.title === title && cached.expires > Date.now()) return cached.value;
    let value: Metadata | null = null;
    let ttl = 300_000;
    const revision = credentialRevision;
    try {
        const key = await readKey();
        if (!key) return null;
        const apiKey: string = key;
        async function get(endpoint: "search/multi" | "configuration", query: Record<string, string> = {}) {
            const url = new URL(`https://api.themoviedb.org/3/${endpoint}`);
            url.search = new URLSearchParams({ ...query, api_key: apiKey }).toString();
            const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: "error" });
            if (!response.ok) throw new Error("TMDB unavailable");
            return response.json();
        }
        const result = await get("search/multi", { query: title, language: "zh-TW", include_adult: "false" });
        const matches = result.results.filter((r: any) => ["tv", "movie"].includes(r.media_type)
            && [r.name, r.title, r.original_name, r.original_title].some(n => typeof n === "string" && normalize(n) === normalize(title)));
        if (matches.length === 1) {
            const item = matches[0];
            let image: string | undefined;
            if (typeof item.poster_path === "string" && /^\/[A-Za-z\d_.-]+$/.test(item.poster_path)) {
                const config = (await get("configuration")).images;
                if (config.secure_base_url === "https://image.tmdb.org/t/p/") {
                    image = `${config.secure_base_url}${config.poster_sizes.includes("w500") ? "w500" : "original"}${item.poster_path}`;
                }
            }
            if (Number.isSafeInteger(item.id) && item.id > 0) value = {
                name: item.name || item.title || title,
                year: (item.first_air_date || item.release_date || "").slice(0, 4),
                kind: item.media_type, image,
                url: `https://www.themoviedb.org/${item.media_type}/${item.id}`
            };
        }
        ttl = value ? 86_400_000 : 600_000;
    } catch { /* Keep title presence if metadata is unavailable; never log credential-bearing errors. */ }
    if (revision !== credentialRevision) return null;
    cached = { title, expires: Date.now() + ttl, value };
    return value;
}

// Narrow IPC API: no caller-controlled paths, commands, endpoints, or credentials.
export async function poll(_event: IpcMainInvokeEvent, useTmdb: boolean): Promise<Snapshot> {
    if (process.platform !== "win32") return { title: null, metadata: null, status: "僅支援 Windows 桌面版" };
    if (typeof useTmdb !== "boolean") throw new Error("Invalid setting");
    if (pending) return pending;
    pending = (async () => {
        try {
            const { stdout } = await run(join(__dirname, "wwplayer-probe.exe"), [], { windowsHide: true, timeout: 4000, maxBuffer: 16384, encoding: "utf8" });
            const result = JSON.parse(stdout.replace(/^\uFEFF/, ""));
            const title = typeof result.title === "string" && result.title.length <= 2048 ? result.title : null;
            const metadata = title && useTmdb ? await lookup(title) : null;
            return { title, metadata, status: !title ? "未偵測到影片，已清除活動" : metadata ? "已取得片名與 TMDB 資料" : "已取得片名；TMDB 關閉、無法配對或暫時不可用" };
        } catch {
            return { title: null, metadata: null, status: "無法讀取影片；請確認 wwplayer-probe.exe 已安裝" };
        }
    })();
    try { return await pending; } finally { pending = undefined; }
}
