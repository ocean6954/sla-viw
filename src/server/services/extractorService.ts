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
この中から「要件」と「検討事項」を抽出してください。

## 分類基準

### 要件（y）: システムの振る舞いや仕様に影響する情報
抽出する:
- 機能の追加・変更（「〜できるようにしたい」「〜に変更」「〜を追加」）
- 仕様の確定情報（フォント指定、レイアウト仕様、表示ルール）
- クライアントからの要求・質問の転送（「クライアントから〜」で始まる技術的依頼）
- 機能の可否に関する質問（「〜は可能でしょうか？」）
- 仕様変更の通知（「〜なくなりました」「〜に変更になりました」）

### 検討事項（d）: 確定前だが技術判断に影響しうる情報
抽出する:
- 未確定の仕様検討（「〜する？しない？」「確認中」）
- 数量・機材の方針（確定ではないが具体的な数字がある）
- テストアップのURL・認証情報の共有

### 要件でない（n）: 以下は抽出しない
- PR・レビュー依頼、実装完了報告などの開発作業報告
- MTG調整、議事録共有、スケジュール共有
- 印刷依頼、バイク便、レンタカーなどの物理作業・手配
- 資料・リンクのみの短文メッセージ（「資料」「memo」「議事録」）
- 挨拶、お礼、進捗確認などの社交的やりとり
- 見積書作成の依頼（開発仕様ではなく事務作業）
- 機材の貸出管理、返却依頼
- 本番環境のURL、認証情報、ドメイン共有

## 出力ルール
- 原文をそのまま抜き出してください（要約しない）
- 各要件に対応するメッセージのts値を必ず含めてください
- 要件がない場合は空配列を返してください

出力は以下のJSON配列のみを返してください。説明文や\`\`\`は不要です:
[{"originalText": "原文そのまま", "messageTs": "ts値", "type": "y" | "d"}]

会話ログ:
${messagesText}`;

  const result = await callClaude(prompt);

  // JSONパース
  let parsed: Array<{ originalText: string; messageTs: string; type?: "y" | "d" }>;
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
    requirementType: item.type ?? "y",
  }));
}

function getChannelDir(channelName: string): string {
  return join(REQUIREMENTS_DIR, channelName);
}

export async function loadRequirementDoc(
  channelName: string
): Promise<RequirementDoc | null> {
  try {
    const raw = await readFile(
      join(getChannelDir(channelName), "requirements.json"),
      "utf-8"
    );
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function generateMarkdown(doc: RequirementDoc): string {
  const lines: string[] = [
    `# ${doc.channelName}`,
    "",
  ];

  const reqs = doc.requirements.filter((r) => r.requirementType === "y");
  const discussions = doc.requirements.filter((r) => r.requirementType === "d");

  if (reqs.length > 0) {
    lines.push("## 仕様", "");
    for (const r of reqs) {
      lines.push(`- ${r.originalText.replace(/\n/g, " ")}`, `  - [Slack](${r.slackLink})`, "");
    }
  }

  if (discussions.length > 0) {
    lines.push("## 検討事項", "");
    for (const r of discussions) {
      lines.push(`- ${r.originalText.replace(/\n/g, " ")}`, `  - [Slack](${r.slackLink})`, "");
    }
  }

  return lines.join("\n");
}

export async function saveRequirementDoc(
  doc: RequirementDoc
): Promise<void> {
  const dir = getChannelDir(doc.channelName);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "requirements.json"),
    JSON.stringify(doc, null, 2)
  );
  await writeFile(
    join(dir, "requirements.md"),
    generateMarkdown(doc)
  );
}
