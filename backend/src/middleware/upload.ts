import path from "node:path";
import multer from "multer";
import { ALLOWED_EXTENSIONS, ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES } from "../config/upload.js";
import { AppError } from "../lib/errors.js";

export const uploadSingleDocument = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension) || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new AppError(400, "Unsupported document type. Only PDF and CSV files are accepted."));
      return;
    }
    cb(null, true);
  },
}).single("file");
