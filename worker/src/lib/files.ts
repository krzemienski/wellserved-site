import type { Ctx, Env } from "../env";
import { ApiError, requireConfigured } from "./http";

/** R2 key conventions (§3.8). The bucket is private; nothing is publicly addressable. */
export const keys = {
  applicationDoc: (applicationId: string, docId: string) => `applications/${applicationId}/${docId}`,
  resume: (introId: string) => `intros/${introId}/resume.pdf`,
  logo: (partnerId: string, ext: string) => `partners/${partnerId}/logo.${ext}`,
  export: (userId: string, id: string) => `exports/${userId}/${id}.zip`,
};

export function bucket(env: Env): R2Bucket {
  requireConfigured(env, "files");
  return env.FILES!;
}

/** Content type from the file's first bytes, never from the client's claim. */
export function sniff(bytes: Uint8Array): string | null {
  const b = (i: number) => bytes[i];
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(4, 8) === "ftyp" && /^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(ascii(8, 12))) return "image/heic";
  const head = new TextDecoder().decode(bytes.slice(0, 512)).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "image/svg+xml";
  return null;
}

export type Upload = { bytes: Uint8Array; filename: string; type: string; size: number };

/** Reads the single `file` field of a multipart body and enforces type (415) and size (413) (§3.4). */
export async function readUpload(
  c: Ctx,
  opts: { allowed: string[]; maxBytes: number; tooBig: string; badType: string },
): Promise<{ upload: Upload; fields: Record<string, string> }> {
  const len = Number(c.req.header("content-length") ?? 0);
  if (len > opts.maxBytes + 64 * 1024) throw new ApiError(413, "file_too_large", opts.tooBig);
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    throw new ApiError(400, "validation_failed", "Send the file as multipart/form-data in a field named file.");
  }
  const file = form.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, "validation_failed", "Choose a file to upload.", { file: "Choose a file to upload." });
  if (file.size > opts.maxBytes) throw new ApiError(413, "file_too_large", opts.tooBig);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type || !opts.allowed.includes(type)) throw new ApiError(415, "unsupported_file_type", opts.badType);
  const fields: Record<string, string> = {};
  form.forEach((v, k) => {
    if (typeof v === "string") fields[k] = v;
  });
  const filename = (file.name || "upload").replace(/[^\w.\- ()]+/g, "_").slice(0, 120);
  return { upload: { bytes, filename, type, size: file.size }, fields };
}

export function streamObject(obj: R2ObjectBody, filename: string, contentType: string, cache: string) {
  return new Response(obj.body, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${filename.replace(/"/g, "")}"`,
      "Cache-Control": cache,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const uploadTypes = (env: Env) => env.UPLOAD_TYPES.split(",").map((s) => s.trim());
