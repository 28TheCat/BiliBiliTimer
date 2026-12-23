// 在独立测试目录安装 jsdom@26，将 NODE_PATH 指向该目录的 node_modules。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInContext } = require('node:vm');
const { setTimeout: wait } = require('node:timers/promises');
const { JSDOM } = require('jsdom');

function page(t, html, entries) {
    const dom = new JSDOM(html, {
        url: 'https://www.bilibili.com/video/BVtest/?p=3', runScripts: 'outside-only'
    });
    const { window } = dom;
    t.after(() => {
        runInContext('markerObserver.disconnect()', dom.getInternalVMContext());
        window.close();
    });
    window.chrome = {
        runtime: { onMessage: { addListener() {} } },
        storage: {
            onChanged: { addListener() {} },
            sync: { get: async () => ({ BiliTimer_marker: { BVtest: entries } }) }
        }
    };
    const scripts = require('../manifest.json').content_scripts[0].js;
    for (const script of scripts.filter(path => /\/(playerAdapter|content)\.js$/.test(path))) {
        runInContext(readFileSync(join(__dirname, '..', script), 'utf8'), dom.getInternalVMContext());
    }
    return window.document;
}

test('倒序、缺省首集、无效链接和跨视频链接', async t => {
    const doc = page(t, `
        <a href="?p=2">评论</a>
        <div class="list-box">
            <a href="#"><span class="clickitem"></span></a>
            <a href="/video/BVother?p=2"></a>
            <a href="https://example.com/video/BVtest?p=2"></a>
            <a href="?p=2x"></a>
            <a href="?p=3"><span id="third" class="clickitem"></span></a>
            <a href="/video/BVtest/" id="first"></a>
        </div>`, [[1, 'A'], [2, 'B'], ['3', 'C']]);
    await wait(160);
    assert.deepEqual([...doc.querySelectorAll('.bili-timer-marker')].map(
        span => [span.textContent, span.nextElementSibling.id]), [['C', 'third'], ['A', 'first']]);
});

test('虚拟列表换集，优先使用链接，移除链接后恢复属性定位', async t => {
    const doc = page(t, `<div class="video-pod__list">
        <div data-bvid="BVtest" data-p="2"></div>
        <a href="?p=2"></a></div>`, [[2, 'B'], [4, 'D']]);
    await wait(160);
    const link = doc.querySelector('a');
    assert.equal(link.previousElementSibling.textContent, 'B');
    link.href = '?p=4';
    await wait(160);
    assert.equal(link.previousElementSibling.textContent, 'D');
    assert.equal(doc.querySelector('[data-p]').previousElementSibling.textContent, 'B');
    link.remove();
    doc.querySelector('[data-p]').dataset.bvid = 'BVother';
    await wait(160);
    assert.equal(doc.querySelector('.bili-timer-marker'), null);
});

test('无法匹配时提示，延迟加载后恢复并撤下提示', async t => {
    const doc = page(t, '<div class="list-box"><div class="clickitem"></div></div>', [[1, 'A']]);
    await wait(2250);
    assert.equal(doc.querySelector('.bili-timer-marker'), null);
    assert.match(doc.querySelector('[role=status]').textContent, /数据已保留/);
    doc.body.insertAdjacentHTML('beforeend', '<div id="multi_page"><a href="?p=1"></a></div>');
    await wait(160);
    assert.equal(doc.querySelector('#multi_page .bili-timer-marker').textContent, 'A');
    assert.equal(doc.querySelector('[role=status]'), null);
});
