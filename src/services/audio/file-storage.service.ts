import fs from "fs/promises";
import path from "path";
import os from "os";
import crypto from "crypto";

// In Vercel serverless / AWS Lambda, process.cwd() is read-only (/var/task).
// Only os.tmpdir() (/tmp) is writable.
const UPLOADS_DIR = process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  ? path.join(os.tmpdir(), "fumblecut_uploads")
  : path.join(process.cwd(), "uploads");

export async function ensureUploadsDir(): Promise<string> {
  try {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
  } catch {
    // Directory already exists or created concurrently
  }
  return UPLOADS_DIR;
}

export function generateFileId(): string {
  return crypto.randomUUID();
}

export async function saveUploadedFile(
  fileId: string,
  fileName: string,
  fileBuffer: Buffer
): Promise<{ filePath: string; extension: string }> {
  await ensureUploadsDir();
  const ext = path.extname(fileName).toLowerCase() || ".wav";
  const safeBaseName = `${fileId}${ext}`;
  const filePath = path.join(UPLOADS_DIR, safeBaseName);

  await fs.writeFile(filePath, fileBuffer);
  return { filePath, extension: ext };
}

export async function getFilePathByFileId(fileId: string): Promise<string | null> {
  await ensureUploadsDir();
  const entries = await fs.readdir(UPLOADS_DIR);
  // Match exact base name first, then fallback to prefix match
  const match =
    entries.find((file) => path.parse(file).name === fileId) ||
    entries.find((file) => file === fileId) ||
    entries.find((file) => file.startsWith(fileId));
  if (!match) return null;
  return path.join(UPLOADS_DIR, match);
}

export async function deleteFileByFileId(fileId: string): Promise<boolean> {
  const filePath = await getFilePathByFileId(fileId);
  if (!filePath) return false;
  try {
    await fs.unlink(filePath);
    return true;
  } catch {
    return false;
  }
}
