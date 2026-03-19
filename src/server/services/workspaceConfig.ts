import { SlackService } from "./slackService.js";

export interface WorkspaceConfig {
  key: string;
  name: string;
  domain: string;
  botToken: string;
  userToken: string;
  socketToken?: string;
}

const workspaces: WorkspaceConfig[] = [
  {
    key: "snsnap",
    name: "表（SnSnap）",
    domain: "snsnap",
    botToken: process.env.SNSNAP_BOT_TOKEN || "",
    userToken: process.env.SNSNAP_USER_TOKEN || "",
    socketToken: process.env.SNSNAP_SOCKET_TOKEN,
  },
  {
    key: "snsnap-dev",
    name: "裏（SnSnap Dev）",
    domain: "snsnapdev",
    botToken: process.env.SNSNAP_DEV_BOT_TOKEN || "",
    userToken: process.env.SNSNAP_DEV_USER_TOKEN || "",
    socketToken: process.env.SNSNAP_DEV_SOCKET_TOKEN,
  },
];

const slackClients = new Map<string, SlackService>();

export function getWorkspaces(): WorkspaceConfig[] {
  return workspaces.filter((w) => w.botToken && w.userToken);
}

export function getWorkspace(key: string): WorkspaceConfig | undefined {
  return workspaces.find((w) => w.key === key);
}

export function getSlackClient(workspaceKey: string): SlackService {
  let client = slackClients.get(workspaceKey);
  if (!client) {
    const ws = getWorkspace(workspaceKey);
    if (!ws) throw new Error(`Workspace not found: ${workspaceKey}`);
    client = new SlackService(ws.botToken, ws.userToken);
    slackClients.set(workspaceKey, client);
  }
  return client;
}

// チャンネルIDからワークスペースを特定（登録済みチャンネル用）
export function findWorkspaceByDomain(domain: string): WorkspaceConfig | undefined {
  return workspaces.find((w) => w.domain === domain);
}
