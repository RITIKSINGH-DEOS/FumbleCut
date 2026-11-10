import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

const UPLOADS_DIR = path.join(process.cwd(), "uploads");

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
  const match = entries.find((file) => file.startsWith(fileId));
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
