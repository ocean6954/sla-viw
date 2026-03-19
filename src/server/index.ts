import "dotenv/config";
import express from "express";
import { join } from "node:path";
import slackRoutes from "./routes/slack.js";
import requirementsRoutes from "./routes/requirements.js";
import { ReactionHandler } from "./services/reactionHandler.js";
import { getWorkspaces } from "./services/workspaceConfig.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(join(process.cwd(), "src/client")));

app.use("/api/slack", slackRoutes);
app.use("/api/requirements", requirementsRoutes);

app.listen(PORT, async () => {
  console.log(`Server running at http://localhost:${PORT}`);

  // socketTokenがあるワークスペース全てでリアクション監視
  for (const ws of getWorkspaces()) {
    if (!ws.socketToken) continue;
    const handler = new ReactionHandler(ws.socketToken, ws.key);
    await handler.start();
  }
});
