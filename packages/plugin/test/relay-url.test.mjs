// relayAccessUrl：入口页 pick 链接构造（多客户端"扫谁的码进谁"）
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const { relayAccessUrl, publicUrlFromServer } = await import('../src/relay.mjs');

describe('relayAccessUrl', () => {
  test('portal 服务端 → /_/?pick=<clientId>，保留端口', () => {
    const pub = publicUrlFromServer('https://relay.example.org:9999');
    assert.equal(pub, 'https://relay.example.org:9999/');
    const url = relayAccessUrl(pub, { portal: true, client: 'sample-client' });
    assert.equal(url, 'https://relay.example.org:9999/_/?pick=sample-client');
  });

  test('旧服务端（无 portal 标记）→ 原样公网 URL（无尾斜杠）', () => {
    const pub = publicUrlFromServer('relay.example.org:9999');
    assert.equal(relayAccessUrl(pub, { portal: false, client: 'x' }), 'https://relay.example.org:9999');
    assert.equal(relayAccessUrl(pub, null), 'https://relay.example.org:9999');
  });

  test('hello 未带 client id → 原样 URL，不出坏链接', () => {
    const pub = 'https://r.test:9999/';
    assert.equal(relayAccessUrl(pub, { portal: true }), 'https://r.test:9999');
  });

  test('空公网地址 → 空串（未连接时不出链接）', () => {
    assert.equal(relayAccessUrl('', { portal: true, client: 'x' }), '');
    assert.equal(relayAccessUrl(null, null), '');
  });

  test('client id 特殊字符被 URL 编码', () => {
    const url = relayAccessUrl('https://r.test:9999/', { portal: true, client: 'a b&c' });
    assert.ok(url.includes('pick=a%20b%26c'), url);
  });
});
