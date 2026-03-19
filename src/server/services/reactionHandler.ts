import { SocketModeClient } from "@slack/socket-mode";
import { getSlackClient, getWorkspace } from "./workspaceConfig.js";
import { loadRequirementDoc, saveRequirementDoc } from "./extractorService.js";
import type { Requirement, RequirementDoc } from "../../types/index.js";

const REQUIREMENT_EMOJI = "soushiyou";

function generateId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

function buildSlackLink(
  teamDomain: string,
  channelId: string,
  messageTs: string,
): string {
  const tsNoDecimal = messageTs.replace(".", "");
  return `https://${teamDomain}.slack.com/archives/${channelId}/p${tsNoDecimal}`;
}

export class ReactionHandler {
  private client: SocketModeClient;
  private workspaceKey: string;

  constructor(appToken: string, workspaceKey: string) {
    this.client = new SocketModeClient({ appToken });
    this.workspaceKey = workspaceKey;
  }

  async start(): Promise<void> {
    this.client.on("reaction_added", async ({ event, ack }) => {
      await ack();

      if (event.reaction !== REQUIREMENT_EMOJI) return;
      if (event.item?.type !== "message") return;

      const channelId = event.item.channel as string;
      const messageTs = event.item.ts as string;
      const userId = event.user as string;

      console.log(
        `[Reaction] :${REQUIREMENT_EMOJI}: detected in ${channelId} by ${userId} on ${messageTs}`,
      );

      try {
        await this.saveAsRequirement(channelId, messageTs);
      } catch (error) {
        console.error("[Reaction] Failed to save requirement:", error);
      }
    });

    this.client.on("reaction_removed", async ({ event, ack }) => {
      await ack();

      if (event.reaction !== REQUIREMENT_EMOJI) return;
      if (event.item?.type !== "message") return;

      const channelId = event.item.channel as string;
      const messageTs = event.item.ts as string;
      const userId = event.user as string;

      console.log(
        `[Reaction] :${REQUIREMENT_EMOJI}: removed in ${channelId} by ${userId} on ${messageTs}`,
      );

      try {
        await this.removeRequirement(channelId, messageTs);
      } catch (error) {
        console.error("[Reaction] Failed to remove requirement:", error);
      }
    });

    await this.client.start();
    console.log(
      `[Reaction] Listening for :${REQUIREMENT_EMOJI}: reactions (${this.workspaceKey})`,
    );
  }

  private async saveAsRequirement(
    channelId: string,
    messageTs: string,
  ): Promise<void> {
    const ws = getWorkspace(this.workspaceKey);
    if (!ws) throw new Error(`Workspace not found: ${this.workspaceKey}`);

    const slack = getSlackClient(this.workspaceKey);

    // メッセージ本文を取得
    const messages = await slack.getHistory(channelId, {
      limit: 1,
      oldest: messageTs,
      latest: messageTs,
    });

    // oldest=latest だと取れない場合があるので前後で取得
    let messageText = messages[0]?.text;
    if (!messageText) {
      const around = await slack.getHistory(channelId, {
        limit: 5,
        latest: String(parseFloat(messageTs) + 1),
        oldest: String(parseFloat(messageTs) - 1),
      });
      const found = around.find((m) => m.ts === messageTs);
      messageText = found?.text;
    }

    if (!messageText) {
      console.warn(`[Reaction] Could not fetch message text for ${messageTs}`);
      return;
    }

    // チャンネル名を取得
    const channels = await slack.getChannels();
    const channel = channels.find((ch) => ch.id === channelId);
    const channelName = channel?.name ?? channelId;

    // 既存ドキュメントを読み込み（なければ新規作成）
    let doc = await loadRequirementDoc(channelName);
    if (!doc) {
      doc = {
        channelId,
        channelName,
        requirements: [],
        updatedAt: new Date().toISOString(),
      };
    }

    // 重複チェック（同じメッセージを2回登録しない）
    if (doc.requirements.some((r) => r.messageTs === messageTs)) {
      console.log(`[Reaction] Already registered: ${messageTs}`);
      return;
    }

    const requirement: Requirement = {
      id: generateId(),
      channelId,
      originalText: messageText,
      messageTs,
      slackLink: buildSlackLink(ws.domain, channelId, messageTs),
      extractedAt: new Date().toISOString(),
      requirementType: "y",
    };

    doc.requirements.push(requirement);
    doc.updatedAt = new Date().toISOString();
    await saveRequirementDoc(doc);

    console.log(
      `[Reaction] Saved requirement: ${messageText.substring(0, 50)}...`,
    );
  }

  private async removeRequirement(
    channelId: string,
    messageTs: string,
  ): Promise<void> {
    const ws = getWorkspace(this.workspaceKey);
    if (!ws) return;

    const slack = getSlackClient(this.workspaceKey);
    const channels = await slack.getChannels();
    const channel = channels.find((ch) => ch.id === channelId);
    const channelName = channel?.name ?? channelId;

    const doc = await loadRequirementDoc(channelName);
    if (!doc) return;

    const before = doc.requirements.length;
    doc.requirements = doc.requirements.filter((r) => r.messageTs !== messageTs);

    if (doc.requirements.length === before) {
      console.log(`[Reaction] Not found in requirements: ${messageTs}`);
      return;
    }

    doc.updatedAt = new Date().toISOString();
    await saveRequirementDoc(doc);
    console.log(`[Reaction] Removed requirement: ${messageTs}`);
  }
}
