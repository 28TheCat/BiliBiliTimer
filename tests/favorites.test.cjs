// 与 markers.test.cjs 共用 jsdom@26。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const { JSDOM } = require('jsdom');

const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
const video = id => ({ id, type: 2, duration: 60 });
const page = (medias, total, has_more = false) => ({
    code: 0, data: { info: { id: 123, title: '课程', media_count: total }, medias, has_more }
});

async function popup(t, responses, url = 'https://www.bilibili.com/list/ml123?bvid=BVtest') {
    const dom = new JSDOM(read('popup.html'), { runScripts: 'outside-only' });
    t.after(() => dom.window.close());
    const w = dom.window;
    const pages = [];
    Object.assign(w, { AbortSignal, AbortController });
    w.fetch = async (url, options) => {
        pages.push(url.searchParams.get('pn'));
        assert.equal(url.searchParams.get('media_id'), '123');
        assert.equal(options.credentials, 'include');
        return { ok: true, json: async () => responses.shift() };
    };
    w.chrome = {
        runtime: { getManifest: () => ({ version: 'test' }) },
        tabs: {
            query: async () => [{ id: 1, url }], onUpdated: { addListener() {} },
            sendMessage: async (_, msg) => msg.action === 'GetPlaybackState'
                ? { bvid: 'BVtest', page: 1, ready: true, duration: 60, currentTime: 15 }
                : { vtype: 2, data: { pages: [video(1), video(2)] } }
        },
        storage: { onChanged: { addListener() {} }, sync: { get: async () => ({}) }, session: { get: async () => ({}) } }
    };
    for (const script of w.document.scripts) w.eval(read(script.getAttribute('src')));
    await flush();
    return { w, pages, el: id => w.document.getElementById(id) };
}

test('播放全部按页读取，跳过非视频、失效和无时长项', async t => {
    const { pages, el, w } = await popup(t, [
        page(Array.from({ length: 20 }, (_, i) => video(i + 1)), 24, true),
        page([video(21), { ...video(22), attr: 9 }, { ...video(23), type: 12 }, video(24)].map(
            v => v.id === 24 ? { ...v, duration: 0 } : v), 24)
    ]);
    assert.deepEqual(pages, ['1', '2']);
    assert.equal(el('folder-time').textContent, '21min');
    assert.match(el('folder-status').textContent, /跳过 3 项/);
    assert.equal(el('video-timer').hidden, true);
    assert.equal(w.favoriteFolderId('https://www.bilibili.com/medialist/play/ml123'), '123');
    for (const path of ['list/watchlater', 'list/123?sid=123', 'list/ml123x']) {
        assert.equal(w.favoriteFolderId('https://www.bilibili.com/' + path), null);
    }
});

test('空间收藏夹无权限后重试，空收藏夹显示零', async t => {
    const { el } = await popup(t, [{ code: -403 }, page(null, 0)], 'https://space.bilibili.com/42/favlist?fid=123');
    assert.match(el('folder-status').textContent, /登录/);
    el('folder-refresh').click();
    await flush();
    assert.equal(el('folder-time').textContent, '0s');
    assert.equal(el('folder-status').textContent, '收藏夹为空');
});

test('重复、截断、接口失败或总数变化时不展示部分时长', async t => {
    for (const next of [page([video(1)], 2), page([], 2), { code: -400 }, page([video(2)], 3)]) {
        const { el } = await popup(t, [page([video(1)], 2, true), next]);
        assert.equal(el('folder-time').textContent, '—');
        assert.match(el('folder-status').textContent, /重新统计|重试/);
    }
});

test('普通视频页仍按播放位置计算，不请求收藏夹', async t => {
    const { pages, el } = await popup(t, [], 'https://www.bilibili.com/video/BVtest');
    assert.deepEqual(pages, []);
    assert.equal(el('favorites').hidden, true);
    assert.equal(el('showtime').value, '1min 45s');
});
