function getRandomValues(typedArray) {
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    return globalThis.crypto.getRandomValues(typedArray);
  }
  const bytes = new Uint8Array(
    typedArray.buffer,
    typedArray.byteOffset,
    typedArray.byteLength
  );
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return typedArray;
}

const subtle =
  typeof globalThis !== 'undefined' && globalThis.crypto
    ? globalThis.crypto.subtle
    : undefined;

const shim = {
  ensureSecure: () => {},
  getRandomValues,
  subtle,
};

module.exports = Object.assign({ default: shim }, shim);
