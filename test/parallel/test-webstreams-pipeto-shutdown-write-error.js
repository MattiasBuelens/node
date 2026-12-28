'use strict';

// If a pending write rejects while pipeTo() is shutting down, the shutdown
// action must still be performed, and pipeTo() must reject with the error that
// caused the shutdown rather than with the write error.

const common = require('../common');
const assert = require('assert');
const { setImmediate: tick } = require('timers/promises');
const { ReadableStream, WritableStream } = require('stream/web');

const abortReason = new Error('abort reason');
const sourceError = new Error('source error');
const writeError = new Error('write error');

async function startPipe(options, cancel = common.mustNotCall('cancel')) {
  let controller;
  const { promise, reject } = Promise.withResolvers();
  const rs = new ReadableStream({
    start(c) {
      controller = c;
      c.enqueue('a');
      c.enqueue('b');
    },
    cancel,
  });
  const ws = new WritableStream({
    // The queued second write is never passed to the sink.
    write: common.mustCall(() => promise),
    abort: common.mustNotCall('abort'),
  }, { highWaterMark: Infinity });
  const pipe = rs.pipeTo(ws, options);
  await tick();
  return { controller, pipe, failWrite: () => reject(writeError) };
}

async function testAbortSignal(options) {
  const ac = new AbortController();
  const cancel = options.preventCancel ?
    common.mustNotCall('cancel') :
    common.mustCall((reason) => assert.strictEqual(reason, abortReason));
  const { pipe, failWrite } =
    await startPipe({ ...options, signal: ac.signal }, cancel);
  ac.abort(abortReason);
  failWrite();
  await assert.rejects(pipe, abortReason);
}

async function testSourceError(options) {
  const { controller, pipe, failWrite } = await startPipe(options);
  controller.error(sourceError);
  failWrite();
  await assert.rejects(pipe, sourceError);
}

async function testSourceClose(options) {
  const { controller, pipe, failWrite } = await startPipe(options);
  controller.close();
  failWrite();
  // There is no other error to report here.
  await assert.rejects(pipe, writeError);
}

Promise.all([
  testAbortSignal({}),
  testAbortSignal({ preventAbort: true }),
  testAbortSignal({ preventCancel: true }),
  testAbortSignal({ preventAbort: true, preventCancel: true }),
  testSourceError({}),
  testSourceError({ preventAbort: true }),
  testSourceClose({}),
  testSourceClose({ preventClose: true }),
]).then(common.mustCall());
