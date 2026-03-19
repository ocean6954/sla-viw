import { WebClient } from "@slack/web-api";
import type { SlackChannel, SlackMessage, SlackUser } from "../../types/index.js";

export class SlackService {
  private botClient: WebClient;
  private userClient: WebClient;
  private userCache = new Map<string, SlackUser>();

  constructor(botToken: string, userToken: string) {
    this.botClient = new WebClient(botToken);
    this.userClient = new WebClient(userToken);
  }

  async getUsers(userIds: string[]): Promise<Record<string, SlackUser>> {
    const result: Record<string, SlackUser> = {};
    const uncached = userIds.filter((id) => !this.userCache.has(id));

    // キャッシュにないユーザーだけAPIで取得
    for (const id of uncached) {
      try {
        const res = await this.botClient.users.info({ user: id });
        if (res.user) {
          const user: SlackUser = {
            id: res.user.id!,
            name: res.user.name!,
            displayName:
              res.user.profile?.display_name ||
              res.user.real_name ||
              res.user.name!,
            avatar: res.user.profile?.image_48 ?? "",
          };
          this.userCache.set(id, user);
        }
        await new Promise((r) => setTimeout(r, 200));
      } catch {
        // ユーザー取得失敗は無視（削除済みユーザー等）
      }
    }

    for (const id of userIds) {
      const cached = this.userCache.get(id);
      if (cached) result[id] = cached;
    }
    return result;
  }

  async getChannels(): Promise<SlackChannel[]> {
    const allChannels: SlackChannel[] = [];
    let cursor: string | undefined;

    do {
      const result = await this.userClient.conversations.list({
        types: "public_channel",
        exclude_archived: true,
        limit: 200,
        cursor,
      });

      const page = (result.channels ?? [])
        .filter((ch) => ch.is_member)
        .map((ch) => ({
          id: ch.id!,
          name: ch.name!,
          is_member: true,
          num_members: ch.num_members,
        }));

      allChannels.push(...page);
      cursor = result.response_metadata?.next_cursor || undefined;
    } while (cursor);

    return allChannels;
  }

  async getHistory(
    channelId: string,
    options: { limit?: number; oldest?: string; latest?: string } = {}
  ): Promise<SlackMessage[]> {
    const limit = options.limit ?? 1000;
    const allMessages: SlackMessage[] = [];
    let cursor: string | undefined;
    const perPage = Math.min(limit, 200);

    do {
      try {
        const result = await this.userClient.conversations.history({
          channel: channelId,
          limit: perPage,
          cursor,
          oldest: options.oldest,
          latest: options.latest,
        });

        allMessages.push(...((result.messages ?? []) as SlackMessage[]));
        cursor = result.response_metadata?.next_cursor || undefined;

        // レート制限対策: リクエスト間に1秒待機（Tier 3: 50+/min）
        if (cursor && allMessages.length < limit) {
          await new Promise((r) => setTimeout(r, 1000));
        }
      } catch (error: unknown) {
        if (
          error instanceof Error &&
          "data" in error &&
          (error as { data?: { retry_after?: number } }).data?.retry_after
        ) {
          const retryAfter =
            (error as { data: { retry_after: number } }).data.retry_after;
          await new Promise((r) => setTimeout(r, retryAfter * 1000));
          continue;
        }
        throw error;
      }
    } while (cursor && allMessages.length < limit);

    return allMessages.slice(0, limit);
  }

  async getReplies(
    channelId: string,
    threadTs: string
  ): Promise<SlackMessage[]> {
    const allMessages: SlackMessage[] = [];
    let cursor: string | undefined;

    do {
      try {
        const result = await this.userClient.conversations.replies({
          channel: channelId,
          ts: threadTs,
          limit: 200,
          cursor,
        });

        allMessages.push(...((result.messages ?? []) as SlackMessage[]));
        cursor = result.response_metadata?.next_cursor || undefined;

        if (cursor) {
          await new Promise((r) => setTimeout(r, 1000));
        }
      } catch (error: unknown) {
        if (
          error instanceof Error &&
          "data" in error &&
          (error as { data?: { retry_after?: number } }).data?.retry_after
        ) {
          const retryAfter =
            (error as { data: { retry_after: number } }).data.retry_after;
          await new Promise((r) => setTimeout(r, retryAfter * 1000));
          continue;
        }
        throw error;
      }
    } while (cursor);

    // 先頭は親メッセージ自身なので除外
    return allMessages.slice(1);
  }
}
