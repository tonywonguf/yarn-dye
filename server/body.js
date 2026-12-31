// The body of a request, at most `max` bytes: null for a longer one, and the rest is not read.
// Content-Length can be missing, so the bytes are counted as they come.
export async function readBytes(request, max) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const got = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) {
      await reader.cancel();
      return null;
    }
    got.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const part of got) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}
