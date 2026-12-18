import { Buffer } from 'node:buffer';

/**
 * @summary Coerce a number array, Buffer, or Uint8Array to a Buffer.
 * @remarks Already existing Buffers are returned as-is.
 * Uint8Arrays are converted to Buffers without copying; the resulting Buffer shares memory with
 * the view and covers exactly the same bytes (its offset and length are preserved).
 * @param data
 */
export function asBuffer(data: number[] | Buffer | Uint8Array): Buffer {
  if (Array.isArray(data)) {
    return Buffer.from(data);
  }
  if (Buffer.isBuffer(data)) {
    return data;
  }

  return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
}
