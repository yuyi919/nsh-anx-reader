/**
 * Browser shim for Node's `buffer` module used by `nsh-app/src/core/*`.
 */

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export interface BrowserBuffer extends Uint8Array {
  toString(encoding?: string): string;
}

function attachToString(bytes: Uint8Array): BrowserBuffer {
  const buf = bytes as BrowserBuffer;
  Object.defineProperty(buf, "toString", {
    value(encoding?: string): string {
      if (encoding === "base64") {
        return bytesToBase64(this);
      }
      return new TextDecoder("utf-8").decode(this);
    },
    configurable: true,
  });
  return buf;
}

export const Buffer = {
  from(input: string | ArrayLike<number> | ArrayBufferView, encoding?: string): BrowserBuffer {
    if (typeof input === "string") {
      if (encoding === "base64") {
        const binary = atob(input);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        return attachToString(bytes);
      }
      return attachToString(new TextEncoder().encode(input));
    }
    if (ArrayBuffer.isView(input)) {
      const view = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      return attachToString(view.slice());
    }
    return attachToString(Uint8Array.from(input));
  },
};
