import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Requirement, RequirementDoc, SlackMessage } from "../../types/index.js";
const REQUIREMENTS_DIR = join(process.cwd(), "data", "requirements");

function generateId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

function buildSlackLink(
  teamDomain: string,
  channelId: string,
  messageTs: string
): string {
  const tsNoDecimal = messageTs.replace(".", "");
  return `https://${teamDomain}.slack.com/archives/${channelId}/p${tsNoDecimal}`;
}

async function callClaude(prompt: string): Promise<string> {
  const env = { ...process.env };
  delete env.CLAUDECODE;

  return new Promise((resolve, reject) => {
    const child = spawn("claude", ["-p"], {
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data: Buffer) => { stdout += data.toString(); });
    child.stderr.on("data", (data: Buffer) => { stderr += data.toString(); });

    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(`claude exited with code ${code}: ${stderr}`));
      }
    });

    child.on("error", reject);

    // stdinでプロンプトを渡す
    child.stdin.write(prompt);
    child.stdin.end();

    setTimeout(() => {
      child.kill();
      reject(new Error("claude CLI timed out"));
    }, 120_000);
  });
}

export async function extractRequirements(
  messages: SlackMessage[],
  channelId: string,
  channelName: string,
  teamDomain: string
): Promise<Requirement[]> {
  if (messages.length === 0) return [];

  // メッセージをテキスト化
  const messagesText = messages
    .filter((m) => m.text && !m.subtype)
    .map((m) => `[ts:${m.ts}] [user:${m.user ?? "unknown"}] ${m.text}`)
    .join("\n");

  const prompt = `以下はSlackチャンネル「#${channelName}」の会話ログです。
この中から「要件」になりそうな箇所を抽出してください。

ルール:
- 要件とは: 機能要望、仕様に関する決定事項、制約条件、ビジネスルール、依頼内容など
- 原文をそのまま抜き出してください（要約しない）
- 各要件に対応するメッセージのts値を必ず含めてください
- 要件がない場合は空配列を返してください

出力は以下のJSON配列のみを返してください。説明文や\`\`\`は不要です:
[{"originalText": "原文そのまま", "messageTs": "ts値"}]

会話ログ:
${messagesText}`;

  const result = await callClaude(prompt);

  // JSONパース
  let parsed: Array<{ originalText: string; messageTs: string }>;
  try {
    // コードブロックが含まれている場合に対応
    const jsonStr = result.replace(/```json?\n?/g, "").replace(/```/g, "").trim();
    parsed = JSON.parse(jsonStr);
  } catch {
    console.error("[Extractor] Failed to parse Claude response:", result);
    return [];
  }

  return parsed.map((item) => ({
    id: generateId(),
    channelId,
    originalText: item.originalText,
    messageTs: item.messageTs,
    slackLink: buildSlackLink(teamDomain, channelId, item.messageTs),
    extractedAt: new Date().toISOString(),
  }));
}

export async function loadRequirementDoc(
  channelId: string
): Promise<RequirementDoc | null> {
  try {
    const raw = await readFile(
      join(REQUIREMENTS_DIR, `${channelId}.json`),
      "utf-8"
    );
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveRequirementDoc(
  doc: RequirementDoc
): Promise<void> {
  await mkdir(REQUIREMENTS_DIR, { recursive: true });
  await writeFile(
    join(REQUIREMENTS_DIR, `${doc.channelId}.json`),
    JSON.stringify(doc, null, 2)
  );
}
