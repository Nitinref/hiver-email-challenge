import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import "dotenv/config";

import apiRoutes from "./routes/index.js";
import { notFoundHandler, errorHandler } from "./utils/http.js";
import { env } from "./utils/env.js";

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, "..", "public");

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(publicDir));

app.use("/", apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

function startServer() {
  const port = env.PORT;

  app.listen(port, () => {
    console.log(`Hiver challenge API listening on port ${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}

export { app, startServer };
