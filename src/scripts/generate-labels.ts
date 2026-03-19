import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

interface RawMessage {
  ts: string;
  text?: string;
  type: string;
  subtype?: string;
}

interface ChannelData {
  channel: { id: string; name: string };
  messages: RawMessage[];
}

const DATA_DIR = join(__dirname, "../../data");
const INPUT_FILE = join(
  DATA_DIR,
  "2603_GooglePixel_受託コンテンツ_1773907682654.json"
);
const OUTPUT_DIR = join(DATA_DIR, "labels");

// --- メイン処理 ---

const raw = readFileSync(INPUT_FILE, "utf-8");
const data: ChannelData = JSON.parse(raw);
const { channel, messages } = data;

// subtype付き・空テキストを除外
const filtered = messages.filter((m) => !m.subtype && m.text?.trim());

// 時系列順（古い順）にソート
filtered.sort((a, b) => parseFloat(a.ts) - parseFloat(b.ts));

// メッセージテキストをラベル付けファイル用に1行に整形する
function formatText(text: string): string {
  return (
    text
      // Slackメンション <@U12345> → 除去
      .replace(/<@\w+>/g, "")
      // Slackリンク <https://...|表示テキスト> → 除去
      .replace(/<https?:\/\/[^>]+>/g, "")
      // mailto リンク → 除去
      .replace(/<mailto:[^>]+>/g, "")
      // <!here> <!channel> <!subteam^xxx> など → 除去
      .replace(/<![^>]+>/g, "")
      // Slack絵文字 :emoji_name: → 除去
      .replace(/:[a-z0-9_+-]+:/g, "")
      // Slack取消線 ~text~ → 除去
      .replace(/~[^~]+~/g, "")
      // 取消線の残骸 ~~ → 除去
      .replace(/~~/g, "")
      // 空カッコの残骸 () （） ( ) （ ） → 除去
      .replace(/[（(]\s*[）)]/g, "")
      // メンション除去後に残った先頭の孤立カッコ
      .replace(/^\s*[（(]\s*/gm, "")
      // &gt; &lt; &amp; → 実体に戻す
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&")
      // 改行→スペース（1行にまとめる）
      .replace(/\r?\n/g, " ")
      // 連続スペース・先頭末尾の空白を整理
      .replace(/\s+/g, " ")
      .trim()
  );
}

// 出力生成
const lines: string[] = [
  `# Channel: #${channel.name} (${channel.id})`,
  `# 各行の [] にy（要件）/ d（検討事項）/ n（要件でない）を入力してください`,
  `#`,
];

for (const msg of filtered) {
  const text = formatText(msg.text!);
  if (!text) continue; // 整形後に空になったメッセージはスキップ
  lines.push(`[] ${text} ${msg.ts}`);
}

// 書き出し
mkdirSync(OUTPUT_DIR, { recursive: true });
const outputPath = join(OUTPUT_DIR, `${channel.id}.md`);
writeFileSync(outputPath, lines.join("\n") + "\n", "utf-8");

console.log(`Generated: ${outputPath}`);
console.log(`Total messages: ${messages.length}`);
console.log(`Filtered (subtype/empty removed): ${filtered.length}`);
