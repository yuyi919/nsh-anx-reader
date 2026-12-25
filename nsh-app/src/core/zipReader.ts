import { Buffer } from "buffer";
import { inflateRawSync } from "zlib";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;

/**
 * Normalizes a POSIX path inside a ZIP archive (removes leading slashes and resolves `.` / `..`).
 */
export function normalizeZipPath(rawPath: string): string {
  const parts = rawPath.replace(/\\/g, "/").split("/");
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

/**
 * Resolves a relative href inside an EPUB ZIP against a base file path.
 */
export function resolveZipPath(baseFilePath: string, relativeHref: string): string {
  const cleanHref = relativeHref.split("#")[0].split("?")[0].trim();
  let decoded = cleanHref;
  try {
    decoded = decodeURIComponent(cleanHref);
  } catch {
    decoded = cleanHref;
  }
  if (decoded.startsWith("/")) {
    return normalizeZipPath(decoded.slice(1));
  }
  const baseNormalized = normalizeZipPath(baseFilePath);
  const slashIdx = baseNormalized.lastIndexOf("/");
  const baseDir = slashIdx >= 0 ? baseNormalized.slice(0, slashIdx + 1) : "";
  return normalizeZipPath(baseDir + decoded);
}

function findEocdOffset(view: DataView, byteLength: number): number {
  const minOffset = Math.max(0, byteLength - 65557);
  for (let offset = byteLength - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      const commentLen = view.getUint16(offset + 20, true);
      if (offset + 22 + commentLen === byteLength) {
        return offset;
      }
    }
  }
  throw new Error("Invalid EPUB archive: ZIP End of Central Directory not found.");
}

/**
 * Extracts all file entries from a ZIP archive (EPUB container) using standard `zlib` and `buffer`.
 * Supports STORED (0) and DEFLATE (8) compression methods.
 */
export function readZipEntries(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(view, bytes.byteLength);

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  if (centralDirOffset + centralDirSize > bytes.byteLength) {
    throw new Error("Invalid EPUB archive: Central Directory exceeds archive bounds.");
  }

  const decoder = new TextDecoder("utf-8");
  const entries = new Map<string, Uint8Array>();

  let cursor = centralDirOffset;
  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > bytes.byteLength) break;
    const signature = view.getUint32(cursor, true);
    if (signature !== CENTRAL_DIR_SIGNATURE) {
      throw new Error("Invalid EPUB archive: corrupt Central Directory header.");
    }

    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const rawName = decoder.decode(nameBytes);
    cursor += 46 + nameLen + extraLen + commentLen;

    // Skip directory markers
    if (rawName.endsWith("/")) continue;

    if (localHeaderOffset + 30 > bytes.byteLength) {
      throw new Error(`Invalid EPUB archive: local header out of bounds for ${rawName}.`);
    }
    if (view.getUint32(localHeaderOffset, true) !== LOCAL_FILE_SIGNATURE) {
      throw new Error(`Invalid EPUB archive: corrupt local file header for ${rawName}.`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > bytes.byteLength) {
      throw new Error(`Invalid EPUB archive: entry payload truncated for ${rawName}.`);
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    let fileBytes: Uint8Array;
    if (compressionMethod === 0) {
      fileBytes = compressedSlice.slice();
    } else if (compressionMethod === 8) {
      const inflated = inflateRawSync(Buffer.from(compressedSlice));
      fileBytes = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
    } else {
      throw new Error(
        `Unsupported ZIP compression method (${compressionMethod}) for entry ${rawName}.`,
      );
    }

    entries.set(normalizeZipPath(rawName), fileBytes);
  }

  return entries;
}
