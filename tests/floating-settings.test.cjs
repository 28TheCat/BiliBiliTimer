const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8');

test('右键直接显示设置，关闭后左键仍进入计时面板', async t => {
    const page = new JSDOM('', { url: 'https://www.bilibili.com/video/BVtest', runScripts: 'outside-only' });
    const w = page.window;
    t.after(() => w.close());
    w.chrome = {
        runtime: {
            getURL: path => 'chrome-extension://test/' + path,
            getManifest: () => ({ version: 'test' }),
            sendMessage: async () => ({ tabId: 12 })
        },
        storage: {
            sync: { get: async defaults => defaults },
            local: { get: async () => ({}), remove: async () => {} },
            session: { get: async () => ({}), remove: async () => {} },
            onChanged: { addListener() {} }
        },
        tabs: {
            get: async () => ({ id: 12, url: 'https://www.bilibili.com/video/BVtest' }),
            sendMessage: async (_, request) => request.action === 'GetPlaybackState'
                ? { bvid: 'BVtest', page: 2, ready: true, currentTime: 30, duration: 100 }
                : { vtype: 2, data: { pages: [{ duration: 100 }, { duration: 100 }] } },
            onUpdated: { addListener() {} }
        }
    };
    w.readPlaybackState = () => ({});
    w.eval(read('js/floating.js'));
    await flush();
    const root = w.document.getElementById('bili-timer-floating').shadowRoot;
    const toggle = root.getElementById('toggle');
    const rightClick = new w.MouseEvent('contextmenu', { cancelable: true, button: 2 });
    toggle.dispatchEvent(rightClick);
    await flush();
    assert.ok(rightClick.defaultPrevented);
    const url = new URL(root.querySelector('iframe').src);
    assert.equal(url.searchParams.get('view'), 'settings');
    const panel = new JSDOM(read('popup.html'), { url: url.href, runScripts: 'outside-only' });
    t.after(() => panel.window.close());
    panel.window.chrome = w.chrome;
    panel.window.ResizeObserver = class { observe() {} };
    const doc = panel.window.document;
    for (const script of doc.scripts) panel.window.eval(read(script.getAttribute('src')));
    await flush();
    assert.equal(toggle.hidden, false);
    assert.equal(doc.getElementById('settingsPanel').hidden, false);
    assert.equal(doc.getElementById('timer-content').hidden, true);
    doc.getElementById('timer-tab').click();
    await flush();
    assert.equal(doc.getElementById('timer-content').hidden, false);
    assert.equal(doc.getElementById('settingsPanel').hidden, true);
    assert.equal(doc.getElementById('video-timer').hidden, false);
    assert.equal(doc.getElementById('episode-range').hidden, false);
    assert.equal(doc.getElementById('p_start').value, '2');
    assert.ok(doc.getElementById('resetFloatingPosition'));
    doc.getElementById('p_start').value = '1';
    doc.getElementById('p_start').dispatchEvent(new panel.window.Event('input'));
    doc.getElementById('settings-tab').click();
    doc.getElementById('timer-tab').click();
    assert.equal(doc.getElementById('p_start').value, '1');
    toggle.click();
    assert.equal(root.querySelector('iframe'), null);
    toggle.click();
    await flush();
    assert.equal(new URL(root.querySelector('iframe').src).searchParams.has('view'), false);
});
