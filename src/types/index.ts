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
