import { inflateSync } from "fflate";

/**
 * Browser shim for Node's `zlib.inflateRawSync` used by `zipReader.ts`.
 * `fflate.inflateSync` performs synchronous raw RFC1951 DEFLATE decompression.
 */
export function inflateRawSync(input: Uint8Array): Uint8Array {
  return inflateSync(input);
}
