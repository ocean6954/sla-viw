import { SocketModeClient } from "@slack/socket-mode";
import { isRegistered } from "./channelRegistry.js";

export class SocketService {
  private client: SocketModeClient;
  private onMessage?: (channelId: string, text: string, ts: string, userId: string, threadTs?: string) => void;

  constructor(appToken: string) {
    this.client = new SocketModeClient({ appToken });
  }

  setMessageHandler(
    handler: (channelId: string, text: string, ts: string, userId: string, threadTs?: string) => void
  ): void {
    this.onMessage = handler;
  }

  async start(): Promise<void> {
    this.client.on("message", async ({ event, ack }) => {
      await ack();

      // Bot自身のメッセージやsubtypeありは無視
      if (event.bot_id || event.subtype) return;

      const channelId = event.channel as string;
      const registered = await isRegistered(channelId);
      if (!registered) return;

      const text = event.text as string;
      const ts = event.ts as string;
      const userId = event.user as string;
      const threadTs = event.thread_ts as string | undefined;

      console.log(`[Socket] New message in registered channel ${channelId}: ${text?.substring(0, 50)}...`);

      if (this.onMessage) {
        this.onMessage(channelId, text, ts, userId, threadTs);
      }
    });

    await this.client.start();
    console.log("[Socket] Connected to Slack");
  }
}
