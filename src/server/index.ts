import "dotenv/config";
import express from "express";
import { join } from "node:path";
import slackRoutes from "./routes/slack.js";
import requirementsRoutes from "./routes/requirements.js";
import { SocketService } from "./services/socketService.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(join(process.cwd(), "src/client")));

app.use("/api/slack", slackRoutes);
app.use("/api/requirements", requirementsRoutes);

// Socket Mode (裏のみ)
const socket = new SocketService(process.env.SNSNAP_DEV_SOCKET_TOKEN!);
socket.setMessageHandler((channelId, text, ts, userId, threadTs) => {
  // Step 5 で要件判定ロジックを接続予定
  console.log(`[Handler] channelId=${channelId} user=${userId} ts=${ts}`);
});

app.listen(PORT, async () => {
  console.log(`Server running at http://localhost:${PORT}`);
  await socket.start();
});
