export interface SlackMessage {
  ts: string;
  user?: string;
  text?: string;
  type: string;
  subtype?: string;
  thread_ts?: string;
  reply_count?: number;
}

export interface SlackChannel {
  id: string;
  name: string;
  is_member: boolean;
  num_members?: number;
}

export interface SlackUser {
  id: string;
  name: string;
  displayName: string;
  avatar: string;
}

export interface ConversationHistory {
  channel: SlackChannel;
  messages: SlackMessage[];
  users: Record<string, SlackUser>;
  fetchedAt: string;
}

// --- 要件抽出関連 ---

export interface RegisteredChannel {
  id: string;
  name: string;
  workspace: string;
  registeredAt: string;
  lastProcessedTs?: string;
}

export type RequirementType = "y" | "d";

export interface Requirement {
  id: string;
  channelId: string;
  originalText: string;
  messageTs: string;
  threadTs?: string;
  userId?: string;
  slackLink: string;
  extractedAt: string;
  requirementType: RequirementType;
}

export interface RequirementDoc {
  channelId: string;
  channelName: string;
  requirements: Requirement[];
  updatedAt: string;
}
