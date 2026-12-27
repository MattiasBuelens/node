'use strict';
require('../common');
const assert = require('node:assert/strict');
const { test } = require('node:test');

function createByteStream() {
  let controller;
  const stream = new ReadableStream({
    type: 'bytes',
    start(c) { controller = c; },
  });
  return { stream, controller };
}

test('BYOB read rejects a resizable buffer before accessing min', async () => {
  const { stream, controller } = createByteStream();
  controller.enqueue(new Uint8Array([1, 2]));
  const reader = stream.getReader({ mode: 'byob' });
  const buffer = new ArrayBuffer(1, { maxByteLength: 4 });
  await assert.rejects(reader.read(new Uint8Array(buffer), {
    get min() {
      buffer.resize(2);
      return 2;
    },
  }), TypeError);
  assert.equal(buffer.byteLength, 1);
  const { value } = await reader.read(new Uint8Array(2));
  assert.deepEqual(value, new Uint8Array([1, 2]));
});

test('byte stream enqueue rejects a fixed-length view on a resizable buffer', () => {
  const { controller } = createByteStream();
  const buffer = new ArrayBuffer(1, { maxByteLength: 4 });
  const view = new DataView(buffer, 0, 1);
  Object.defineProperty(buffer, 'resizable', { value: false });
  assert.throws(() => controller.enqueue(view), TypeError);
  assert.equal(buffer.byteLength, 1);
});

test('respondWithNewView rejects a resizable buffer and keeps the request valid', async () => {
  const { stream, controller } = createByteStream();
  const reader = stream.getReader({ mode: 'byob' });
  const read = reader.read(new Uint8Array(1));
  const request = controller.byobRequest;
  const view = new Uint8Array(new ArrayBuffer(1, { maxByteLength: 4 }));
  Object.defineProperty(view, 'buffer', { value: new ArrayBuffer(1) });
  assert.throws(() => request.respondWithNewView(view), TypeError);
  request.respondWithNewView(request.view);
  assert.deepEqual((await read).value, new Uint8Array(1));
});
