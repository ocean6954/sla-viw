import { Router } from "express";
import { getSlackClient } from "../services/workspaceConfig.js";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { ConversationHistory } from "../../types/index.js";

const router = Router();

const DATA_DIR = join(process.cwd(), "data");

// デフォルトは裏（snsnap-dev）、?ws=snsnap で本番に切替可能
function getSlack(wsKey?: string) {
  return getSlackClient(wsKey || "snsnap-dev");
}

router.get("/channels", async (req, res) => {
  try {
    const slack = getSlack(req.query.ws as string | undefined);
    const channels = await slack.getChannels();
    res.json(channels);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

router.get("/channels/:id/history", async (req, res) => {
  try {
    const slack = getSlack(req.query.ws as string | undefined);
    const { id } = req.params;
    const limit = Number(req.query.limit) || 100;
    // 日付フィルター: ISO文字列 → Slack timestamp (Unix秒)
    const oldest = req.query.oldest
      ? String(new Date(req.query.oldest as string).getTime() / 1000)
      : undefined;
    const latest = req.query.latest
      ? String(new Date(req.query.latest as string).getTime() / 1000)
      : undefined;

    const channels = await slack.getChannels();
    const channel = channels.find((ch) => ch.id === id);
    if (!channel) {
      res.status(404).json({ error: "Channel not found" });
      return;
    }

    const messages = await slack.getHistory(id, { limit, oldest, latest });

    // メッセージ内のユニークなユーザーIDを収集して名前解決
    const userIds = [...new Set(
      messages.map((m) => m.user).filter((u): u is string => !!u)
    )];
    const users = await slack.getUsers(userIds);

    const history: ConversationHistory = {
      channel,
      messages,
      users,
      fetchedAt: new Date().toISOString(),
    };

    // Save to JSON
    await mkdir(DATA_DIR, { recursive: true });
    const filename = `${channel.name}_${Date.now()}.json`;
    await writeFile(
      join(DATA_DIR, filename),
      JSON.stringify(history, null, 2)
    );

    res.json(history);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

router.get("/channels/:id/threads/:threadTs", async (req, res) => {
  try {
    const slack = getSlack(req.query.ws as string | undefined);
    const { id, threadTs } = req.params;
    const replies = await slack.getReplies(id, threadTs);

    const userIds = [...new Set(
      replies.map((m) => m.user).filter((u): u is string => !!u)
    )];
    const users = await slack.getUsers(userIds);

    res.json({ replies, users });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

export default router;
