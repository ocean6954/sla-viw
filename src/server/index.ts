import "dotenv/config";
import express from "express";
import { join } from "node:path";
import slackRoutes from "./routes/slack.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(join(process.cwd(), "src/client")));

app.use("/api/slack", slackRoutes);

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
