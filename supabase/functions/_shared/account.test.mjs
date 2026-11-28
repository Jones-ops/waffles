import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleDeleteAccount } from './account.js';

const req = ({ token, body, method = 'POST' } = {}) =>
  new Request('https://x/functions/v1/delete-account', {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });

test('deletes only the caller, and only with confirmation', async () => {
  const deleted = [];
  const deps = {
    getUserId: async (t) => ({ 'tok-ada': 'ada-id' })[t] ?? null,
    deleteUser: async (id) => deleted.push(id),
  };
  assert.equal((await handleDeleteAccount(req({ body: { confirm: 'DELETE' } }), deps)).status, 401);
  assert.equal((await handleDeleteAccount(req({ token: 'tok-ada' }), deps)).status, 400);
  assert.equal((await handleDeleteAccount(req({ token: 'tok-ada', body: { confirm: 'yes' } }), deps)).status, 400);
  assert.equal((await handleDeleteAccount(req({ token: 'forged', body: { confirm: 'DELETE' } }), deps)).status, 401);
  assert.equal((await handleDeleteAccount(req({ token: 'tok-ada', method: 'GET' }), deps)).status, 405);
  assert.deepEqual(deleted, []);

  const ok = await handleDeleteAccount(req({ token: 'tok-ada', body: { confirm: 'DELETE', userId: 'someone-else' } }), deps);
  assert.equal(ok.status, 200);
  assert.deepEqual(deleted, ['ada-id'], 'a userId in the body is ignored');
});
