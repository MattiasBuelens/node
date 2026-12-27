'use strict';
require('../common');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { gzipSync } = require('node:zlib');

async function assertRejectedChunk(stream, chunk) {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  await Promise.all([
    assert.rejects(writer.write(chunk), TypeError),
    assert.rejects(reader.read(), TypeError),
  ]);
}

for (const Stream of [CompressionStream, DecompressionStream, TextDecoderStream]) {
  test(`${Stream.name} rejects resizable buffers and views`, async () => {
    // Use valid gzip data so a decompression error cannot mask a conversion bug.
    const data = gzipSync('hello');
    const buffer = new ArrayBuffer(data.length, { maxByteLength: data.length + 1 });
    new Uint8Array(buffer).set(data);
    for (const chunk of [buffer, new Uint8Array(buffer), new DataView(buffer)]) {
      const stream = Stream === TextDecoderStream ? new Stream() : new Stream('gzip');
      await assertRejectedChunk(stream, chunk);
    }
  });
}

test('TextDecoderStream accepts fixed shared buffers and rejects growable ones', async () => {
  const stream = new TextDecoderStream();
  const buffer = new SharedArrayBuffer(1);
  new Uint8Array(buffer)[0] = 65;
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  for (const chunk of [buffer, new Uint8Array(buffer)]) {
    const write = writer.write(chunk);
    assert.equal((await reader.read()).value, 'A');
    await write;
  }
  await writer.close();

  const growable = new SharedArrayBuffer(1, { maxByteLength: 2 });
  await assertRejectedChunk(new TextDecoderStream(), new Uint8Array(growable));
});
