import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uploadDirect } from '../apps/web/lib/file-upload.ts';

test('exact 10 MiB goes directly to storage with no app credentials', async () => {
  const originalFetch = globalThis.fetch;
  const file = new File([new Uint8Array(10 * 1024 * 1024)], 'boundary.pdf', { type: 'application/pdf' });
  const requests = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://storage.example.invalid/signed');
    assert.equal(init.body, file);
    assert.equal(init.body.size, 10485760);
    assert.equal(init.credentials, 'omit');
    assert.deepEqual(init.headers, { 'Content-Type': 'application/pdf' });
    return new Response('', { status: 200 });
  };
  try {
    const result = await uploadDirect(file, async (path, init) => {
      requests.push(path);
      if (path === '/files/sign') {
        assert.equal(JSON.parse(init.body).size, file.size);
        assert.ok(init.body.length < 200);
        return { id: 'file-id', upload_url: 'https://storage.example.invalid/signed', required_headers: { 'Content-Type': 'application/pdf' } };
      }
      return { id: 'file-id', ready: true };
    });
    assert.equal(result.id, 'file-id');
    assert.deepEqual(requests, ['/files/sign', '/files/file-id/complete']);
  } finally { globalThis.fetch = originalFetch; }
});

test('oversized signing rejection remains readable and uploads no bytes', async () => {
  const file = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'over.pdf');
  await assert.rejects(uploadDirect(file, async () => { throw new Error('File exceeds your plan limit'); }), /File exceeds your plan limit/);
});

test('storage failure cannot mark an upload complete', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => new Response('', { status: 403 });
  try {
    await assert.rejects(uploadDirect(new File(['x'], 'x.pdf'), async () => {
      calls++;
      return { id: 'id', upload_url: 'https://storage.example.invalid/signed', required_headers: {} };
    }), /Storage rejected/);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});
