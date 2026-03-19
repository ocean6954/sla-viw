import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { RegisteredChannel } from "../../types/index.js";

const DATA_DIR = join(process.cwd(), "data");
const CHANNELS_FILE = join(DATA_DIR, "channels.json");

async function load(): Promise<RegisteredChannel[]> {
  try {
    const raw = await readFile(CHANNELS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function save(channels: RegisteredChannel[]): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(CHANNELS_FILE, JSON.stringify(channels, null, 2));
}

export async function listChannels(): Promise<RegisteredChannel[]> {
  return load();
}

export async function registerChannel(
  id: string,
  name: string,
  workspace: string
): Promise<RegisteredChannel> {
  const channels = await load();
  const existing = channels.find((ch) => ch.id === id);
  if (existing) return existing;

  const channel: RegisteredChannel = {
    id,
    name,
    workspace,
    registeredAt: new Date().toISOString(),
  };
  channels.push(channel);
  await save(channels);
  return channel;
}

export async function getChannel(id: string): Promise<RegisteredChannel | undefined> {
  const channels = await load();
  return channels.find((ch) => ch.id === id);
}

export async function unregisterChannel(id: string): Promise<boolean> {
  const channels = await load();
  const index = channels.findIndex((ch) => ch.id === id);
  if (index === -1) return false;
  channels.splice(index, 1);
  await save(channels);
  return true;
}

export async function updateLastProcessedTs(
  id: string,
  ts: string
): Promise<void> {
  const channels = await load();
  const channel = channels.find((ch) => ch.id === id);
  if (channel) {
    channel.lastProcessedTs = ts;
    await save(channels);
  }
}

export async function isRegistered(id: string): Promise<boolean> {
  const channels = await load();
  return channels.some((ch) => ch.id === id);
}
