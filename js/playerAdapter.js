// 集中维护 B 站页面结构。仅扫描分集区域，避免命中评论、推荐等同 BV 链接。
const biliPlayerAdapter = (() => {
    const lists = '.list-box, #multi_page, .multi-page, .video-pod__body, .video-pod__list';
    const item = '.clickitem, .video-pod__item, .episode-item';
    const attributes = ['href', 'data-bvid', 'data-p', 'data-page'];

    function video() {
        return document.querySelector(
            '#bilibili-player video, #bilibili-player bwp-video, #bilibiliPlayer video, #bilibiliPlayer bwp-video'
        ) || document.querySelector('video, bwp-video');
    }

    function episodeNumber(value) {
        const number = Number(value);
        return /^\d+$/.test(value) && Number.isSafeInteger(number) && number > 0 ? String(number) : null;
    }

    function linkedEpisode(link, bvid) {
        const href = link.getAttribute('href').trim();
        if (!href || href.startsWith('#')) return null;
        let url;
        try {
            url = new URL(href, document.baseURI);
        } catch {
            return null;
        }
        if (url.origin !== 'https://www.bilibili.com'
            || url.pathname.match(/^\/video\/(BV\w+)\/?$/)?.[1] !== bvid) return null;
        if (!url.searchParams.has('p') && href.startsWith('?')) return null;
        return episodeNumber(url.searchParams.get('p') ?? '1');
    }

    function markerTargets(bvid) {
        const targets = new Map();
        const fallback = new Map();
        for (const list of document.querySelectorAll(lists)) {
            if (list.parentElement?.closest(lists)) continue;
            for (const link of list.querySelectorAll('a[href]')) {
                const p = linkedEpisode(link, bvid);
                if (p && !targets.has(p)) targets.set(p, link.querySelector(item) || link);
            }
            // 无链接的版本仅接受明确的分集编号，绝不按 DOM 顺序推断。
            for (const row of list.querySelectorAll('[data-p], [data-page]')) {
                if (row.closest('a[href]') || row.querySelector('a[href]')) continue;
                const owner = row.closest('[data-bvid]');
                if (!owner || owner.dataset.bvid !== bvid) continue;
                const p = episodeNumber(row.dataset.p ?? row.dataset.page);
                if (p && !fallback.has(p)) fallback.set(p, row);
            }
        }
        for (const [p, row] of fallback) {
            if (!targets.has(p)) targets.set(p, row);
        }
        return targets;
    }

    function listChanged(record) {
        if (record.target.closest?.('.bili-timer-marker')) return false;
        const nodes = [...record.addedNodes, ...record.removedNodes];
        if (nodes.length && nodes.every(node => node.nodeType === 1
            && node.matches('.bili-timer-marker'))) return false;
        return record.target.closest?.(lists) || nodes.some(node => node.nodeType === 1
            && (node.matches(lists) || node.querySelector(lists)));
    }

    return { video, markerTargets, listChanged, attributes };
})();
