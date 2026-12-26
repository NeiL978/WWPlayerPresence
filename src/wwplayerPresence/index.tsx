// SPDX-License-Identifier: GPL-3.0-or-later
import { definePluginSettings } from "@api/Settings";
import { Paragraph } from "@components/Paragraph";
import { Button } from "@components/Button";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import type { Activity } from "@vencord/discord-types";
import { ActivityStatusDisplayType } from "@vencord/discord-types/enums";
import { ApplicationAssetUtils, FluxDispatcher, React, TextInput } from "@webpack/common";

const Native = VencordNative.pluginHelpers.WWPlayerPresence as PluginNative<typeof import("./native")>;
const settings = definePluginSettings({
    applicationId: { type: OptionType.STRING, description: "Discord Application ID", default: "1586032410972389581" },
    useTmdb: { type: OptionType.BOOLEAN, description: "向 TMDB 查詢片名、海報、年份與類型", default: true }
});
let timer: ReturnType<typeof setInterval> | undefined;
let generation = 0;
let busy = false;
let status = "尚未啟動";
const assets = new Map<string, string>();

async function asset(appId: string, key: string) {
    const cacheKey = appId + ":" + key;
    if (assets.has(cacheKey)) return assets.get(cacheKey)!;
    const id = (await ApplicationAssetUtils.fetchAssetIds(appId, [key]))[0];
    if (!id) throw new Error("Image unavailable");
    if (assets.size > 64) assets.clear();
    assets.set(cacheKey, id);
    return id;
}
function publish(activity: Activity | null) {
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "WWPlayerPresence", activity });
}
async function update() {
    if (busy) return;
    busy = true;
    const revision = generation;
    try {
        const { title, metadata, status: message } = await Native.poll(settings.store.useTmdb);
        if (revision !== generation) return;
        status = message;
        const applicationId = settings.store.applicationId;
        if (!title || !/^\d{17,22}$/.test(applicationId)) { publish(null); return; }
        const activity: Activity = {
            application_id: applicationId, name: "WWPlayer", type: 3, flags: 1,
            status_display_type: ActivityStatusDisplayType.DETAILS,
            details: title.slice(0, 128),
            state: metadata ? [metadata.year, metadata.kind === "tv" ? "影集" : "電影", "資料來源 TMDB"].filter(Boolean).join(" · ") : "Watching in WWPlayer"
        };
        try {
            const icon = await asset(applicationId, "wwplayer-icon");
            activity.assets = { large_image: icon, large_text: "WWPlayer" };
            if (metadata?.image) activity.assets = {
                large_image: await asset(applicationId, metadata.image), large_text: (metadata.name + " · TMDB").slice(0, 128),
                small_image: icon, small_text: "WWPlayer"
            };
        } catch { /* Images must not prevent publishing the title. */ }
        if (metadata) {
            activity.buttons = ["在 TMDB 查看"];
            activity.metadata = { button_urls: [metadata.url] };
        }
        if (revision === generation) publish(activity);
    } catch {
        if (revision === generation) { status = "讀取失敗，已清除活動"; publish(null); }
    } finally { busy = false; }
}
function Status() {
    const [text, setText] = React.useState(status);
    const [input, setInput] = React.useState("");
    const [configured, setConfigured] = React.useState(false);
    const [credentialMessage, setCredentialMessage] = React.useState("讀取本機金鑰狀態中…");
    const [feedback, setFeedback] = React.useState("");
    const [working, setWorking] = React.useState(false);
    React.useEffect(() => { const t = setInterval(() => setText(status), 1000); return () => clearInterval(t); }, []);
    React.useEffect(() => {
        let active = true;
        Native.getCredentialStatus().then(result => {
            if (active) { setConfigured(result.configured); setCredentialMessage(result.message); }
        }).catch(() => { if (active) setCredentialMessage("無法讀取金鑰狀態；更新後請完整重啟 Discord"); });
        return () => { active = false; };
    }, []);
    async function perform(action: "test" | "save" | "clear") {
        setWorking(true);
        setFeedback("");
        try {
            const result = action === "test" ? await Native.testApi(input) : action === "save" ? await Native.saveApiKey(input) : await Native.clearApiKey();
            setFeedback(result.message);
            if (result.ok && action !== "test") {
                setInput("");
                const state = await Native.getCredentialStatus();
                setConfigured(state.configured);
                setCredentialMessage(state.message);
                void update();
            }
        } catch { setFeedback("操作失敗，請稍後重試；金鑰不會顯示於錯誤訊息"); }
        finally { setWorking(false); }
    }
    return <>
        <Paragraph>{text}</Paragraph>
        <Paragraph>TMDB API Key · {credentialMessage}</Paragraph>
        <TextInput type="password" value={input} onChange={value => { setInput(value); setFeedback(""); }}
            placeholder={configured ? "已設定；輸入新金鑰以更換，留白可測試現有金鑰" : "輸入 TMDB API Key（32 位）"}
            disabled={working} autoComplete="off" aria-label="TMDB API Key" />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <Button disabled={working || (!input.trim() && !configured)} onClick={() => void perform("test")}>測試 API</Button>
            <Button disabled={working || !input.trim()} onClick={() => void perform("save")}>儲存並驗證</Button>
            <Button variant="dangerSecondary" disabled={working || !configured} onClick={() => void perform("clear")}>移除金鑰</Button>
        </div>
        <Paragraph>{working ? "處理中…" : feedback}</Paragraph>
        <Paragraph>「測試 API」不儲存輸入內容；「儲存並驗證」認證成功後才更新金鑰。輸入只傳給本機儲存及 TMDB 認證，不放入 Vencord 雲端同步。Windows 重灌或換電腦後需重新輸入。</Paragraph>
        <Paragraph>每 15 秒自動更新。暫停時保留片名；尚未提供集數與播放進度。</Paragraph>
        <Paragraph>資料與圖片來源 TMDB。This product uses the TMDB API but is not endorsed or certified by TMDB.</Paragraph>
    </>;
}
export default definePlugin({
    name: "WWPlayerPresence",
    description: "自動顯示 WWPlayer 片名及 TMDB 海報，不需手動啟動橋接程式。",
    authors: [{ name: "Local", id: 0n }],
    enabledByDefault: true,
    settings,
    settingsAboutComponent: Status,
    start() { generation++; void update(); timer = setInterval(() => void update(), 15000); },
    stop() { generation++; if (timer) clearInterval(timer); timer = undefined; status = "已停止"; publish(null); },
    flux: { START_SESSION() { FluxDispatcher.wait(() => void update()); } }
});

