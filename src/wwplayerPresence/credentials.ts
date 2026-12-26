// SPDX-License-Identifier: GPL-3.0-or-later
import { DATA_DIR } from "@main/utils/constants";
import { safeStorage } from "electron";
import { mkdir, readFile, rename, writeFile } from "fs/promises";
import { join } from "path";

const file = join(DATA_DIR, "wwplayer-presence.json");
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(action: () => Promise<T>): Promise<T> {
    const next = queue.then(action, action);
    queue = next.catch(() => {});
    return next;
}
export function validKey(key: unknown): key is string {
    return typeof key === "string" && /^[a-f\d]{32}$/i.test(key);
}
async function writeKey(key: string | null) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("Local encryption unavailable");
    const encrypted = key ? safeStorage.encryptString(key).toString("base64") : null;
    await mkdir(DATA_DIR, { recursive: true });
    const temporary = file + ".tmp";
    await writeFile(temporary, JSON.stringify({ version: 1, encrypted_api_key: encrypted }), { encoding: "utf8", mode: 0o600 });
    await rename(temporary, file);
}
// Only the native process receives the stored secret. The renderer gets status only.
export function readKey(): Promise<string | null> {
    return serialized(async () => {
        const config = JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));
        if (!safeStorage.isEncryptionAvailable()) throw new Error("Local encryption unavailable");
        if (typeof config.encrypted_api_key === "string") {
            const key = safeStorage.decryptString(Buffer.from(config.encrypted_api_key, "base64"));
            return validKey(key) ? key : null;
        }
        // Migrate the previous local plaintext file in place, without a plaintext backup.
        if (validKey(config.tmdb_api_key)) {
            await writeKey(config.tmdb_api_key);
            return config.tmdb_api_key;
        }
        return null;
    });
}
export function storeKey(key: string | null) {
    return serialized(() => writeKey(key));
}
export async function credentialState() {
    try {
        const configured = !!await readKey();
        return { configured, message: configured ? "已儲存金鑰（本機加密，不同步）" : "尚未設定金鑰" };
    } catch (error: any) {
        return { configured: false, message: error?.code === "ENOENT" ? "尚未設定金鑰" : "無法解密或讀取金鑰；請重新輸入" };
    }
}
export async function verifyKey(key: unknown): Promise<{ ok: boolean; message: string; }> {
    if (!validKey(key)) return { ok: false, message: "請輸入 32 位英數字的 TMDB API Key（不是 Read Access Token）" };
    try {
        const url = new URL("https://api.themoviedb.org/3/configuration");
        url.searchParams.set("api_key", key);
        const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: "error" });
        if (response.status === 401 || response.status === 403) return { ok: false, message: "認證失敗，請確認 API Key 是否正確或仍有效" };
        if (!response.ok) return { ok: false, message: "TMDB 暫時無法使用，請稍後重試" };
        const result = await response.json();
        if (!result?.images?.secure_base_url) return { ok: false, message: "TMDB 回覆異常，請稍後重試" };
        return { ok: true, message: "API 認證成功，TMDB 可正常使用" };
    } catch { return { ok: false, message: "無法連線至 TMDB 或請求逾時，金鑰未變更" }; }
}
