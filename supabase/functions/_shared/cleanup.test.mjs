import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleCleanup, safeEqual } from './cleanup.js';

const req = (secret, method = 'POST') =>
  new Request('https://x/functions/v1/cleanup-photos', { method, headers: secret ? { 'x-cron-secret': secret } : {} });

test('safeEqual', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', 'x'), false);
  assert.equal(safeEqual(undefined, 'x'), false);
});

test('cleanup requires the cron secret and removes in batches', async () => {
  const removed = [];
  const cleaned = [];
  const paths = Array.from({ length: 230 }, (_, i) => `c/u/${i}.jpg`);
  const deps = {
    cronSecret: 's3cret',
    listPaths: async () => paths,
    removePaths: async (p) => removed.push(p.length),
    markCleaned: async (p) => cleaned.push(...p),
  };
  assert.equal((await handleCleanup(req('nope'), deps)).status, 401);
  assert.equal((await handleCleanup(req(null), deps)).status, 401);
  assert.equal((await handleCleanup(req('s3cret', 'GET'), deps)).status, 405);
  assert.equal((await handleCleanup(req('s3cret'), { ...deps, cronSecret: '' })).status, 503);
  assert.equal(removed.length, 0, 'nothing removed without the secret');

  const res = await handleCleanup(req('s3cret'), deps);
  assert.deepEqual(await res.json(), { removed: 230 });
  assert.deepEqual(removed, [100, 100, 30]);
  assert.equal(cleaned.length, 230);
});

test('a failed removal is not marked cleaned', async () => {
  const cleaned = [];
  const deps = {
    cronSecret: 's',
    listPaths: async () => ['a.jpg'],
    removePaths: async () => {
      throw new Error('storage down');
    },
    markCleaned: async (p) => cleaned.push(...p),
  };
  await assert.rejects(handleCleanup(req('s'), deps));
  assert.equal(cleaned.length, 0);
});
