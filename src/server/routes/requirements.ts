import { Router } from "express";
import {
  listChannels,
  registerChannel,
  unregisterChannel,
  updateLastProcessedTs,
} from "../services/channelRegistry.js";
import {
  getWorkspaces,
  getWorkspace,
  getSlackClient,
} from "../services/workspaceConfig.js";
import {
  extractRequirements,
  loadRequirementDoc,
  saveRequirementDoc,
} from "../services/extractorService.js";
import type { RequirementDoc } from "../../types/index.js";

const router = Router();

// ワークスペース一覧
router.get("/workspaces", (_req, res) => {
  const workspaces = getWorkspaces().map((w) => ({
    key: w.key,
    name: w.name,
    domain: w.domain,
  }));
  res.json(workspaces);
});

// ワークスペースのチャンネル一覧
router.get("/workspaces/:key/channels", async (req, res) => {
  try {
    const slack = getSlackClient(req.params.key);
    const channels = await slack.getChannels();
    res.json(channels);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// 登録チャンネル一覧
router.get("/channels", async (_req, res) => {
  try {
    const channels = await listChannels();
    res.json(channels);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// チャンネル登録
router.post("/channels", async (req, res) => {
  try {
    const { channelId, workspace } = req.body;
    if (!channelId || !workspace) {
      res.status(400).json({ error: "channelId and workspace are required" });
      return;
    }

    const ws = getWorkspace(workspace);
    if (!ws) {
      res.status(400).json({ error: `Unknown workspace: ${workspace}` });
      return;
    }

    const slack = getSlackClient(workspace);
    const allChannels = await slack.getChannels();
    const slackChannel = allChannels.find((ch) => ch.id === channelId);
    const name = slackChannel?.name ?? channelId;

    const channel = await registerChannel(channelId, name, workspace);
    res.status(201).json({ ...channel, extractionStatus: "started" });

    // バックグラウンドで初回抽出
    (async () => {
      try {
        console.log(`[Extract] Starting initial extraction for #${name} (${ws.name})`);
        const messages = await slack.getHistory(channelId, { limit: 500 });
        const requirements = await extractRequirements(
          messages,
          channelId,
          name,
          ws.domain
        );

        const doc: RequirementDoc = {
          channelId,
          channelName: name,
          requirements,
          updatedAt: new Date().toISOString(),
        };
        await saveRequirementDoc(doc);

        if (messages.length > 0) {
          await updateLastProcessedTs(channelId, messages[0].ts);
        }
        console.log(`[Extract] Done: ${requirements.length} requirements found in #${name}`);
      } catch (error) {
        console.error(`[Extract] Failed for #${name}:`, error);
      }
    })();
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// チャンネル登録解除
router.delete("/channels/:id", async (req, res) => {
  try {
    const removed = await unregisterChannel(req.params.id);
    if (!removed) {
      res.status(404).json({ error: "Channel not registered" });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// チャンネルの要件定義書を取得（チャンネル名で指定）
router.get("/channels/:name/doc", async (req, res) => {
  try {
    const doc = await loadRequirementDoc(req.params.name);
    if (!doc) {
      res.status(404).json({ error: "Requirement doc not found" });
      return;
    }
    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

export default router;
