import "dotenv/config";

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  allowedHosts: (process.env.ALLOWED_HOSTS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  openaiApiKey: process.env.OPEN_AI_API_KEY ?? "",
  dbPath: process.env.DB_PATH ?? "./data/app.db",
  uploadDir: process.env.UPLOAD_DIR ?? "./data/uploads",
};

if (env.allowedHosts.length === 0) {
  throw new Error("ALLOWED_HOSTS must contain at least one origin");
}
