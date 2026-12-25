/**
 * Browser stub for `fs/promises` (only referenced in Desktop-only FileDialog branch).
 */
export async function readFile(_path: string): Promise<Uint8Array> {
  throw new Error("fs/promises.readFile is not available on the Web target.");
}
