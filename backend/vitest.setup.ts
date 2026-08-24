import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const testRoot = path.join(os.tmpdir(), `doc-workbench-test-${crypto.randomUUID()}`);
process.env.DB_PATH = path.join(testRoot, "test.db");
process.env.UPLOAD_DIR = path.join(testRoot, "uploads");
