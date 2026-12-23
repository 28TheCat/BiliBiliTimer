// 工具栏和弹窗共用识别规则，避免把稍后再看、合集或用户 ID 当成收藏夹。
function favoriteFolderId(address) {
    let url;
    try {
        url = new URL(address);
    } catch {
        return null;
    }
    if (url.origin === 'https://www.bilibili.com') {
        return url.pathname.match(/^\/(?:list|medialist\/play)\/ml([1-9]\d*)\/?$/)?.[1] || null;
    }
    if (url.origin === 'https://space.bilibili.com' && /^\/\d+\/favlist\/?$/.test(url.pathname)) {
        const id = url.searchParams.get('fid');
        return /^[1-9]\d*$/.test(id) ? id : null;
    }
    return null;
}

async function readFavoritePage(id, page, signal) {
    const url = new URL('https://api.bilibili.com/x/v3/fav/resource/list');
    url.search = new URLSearchParams({ media_id: id, pn: page, ps: 20, platform: 'web', order: 'mtime' });
    const response = await fetch(url, {
        credentials: 'include', cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])
    });
    if (!response.ok) throw new Error(`收藏夹请求失败（HTTP ${response.status}）`);
    const result = await response.json();
    if (result.code !== 0) {
        throw new Error([-101, -403].includes(result.code)
            ? '请登录 B 站并确认有权访问此收藏夹'
            : `无法读取收藏夹（错误码 ${result.code}），请稍后重试`);
    }
    return result.data;
}

async function sumFavorites(id, signal, onPage) {
    const seen = new Set();
    let total, title, seconds = 0, videos = 0;
    const incomplete = new Error('收藏夹内容有变化或数据不完整，请重新统计');
    for (let page = 1; ; page++) {
        const data = await readFavoritePage(id, page, signal);
        const info = data?.info;
        if (String(info?.id) !== id || !Number.isSafeInteger(info.media_count) || info.media_count < 0) {
            throw incomplete;
        }
        if (page === 1) {
            total = info.media_count;
            title = info.title;
        }
        const items = total === 0 && data.medias === null ? [] : data.medias;
        if (info.media_count !== total || !Array.isArray(items) || (total && !items.length)) throw incomplete;
        for (const item of items) {
            if (!item || !Number.isSafeInteger(item.id) || !Number.isInteger(item.type)) throw incomplete;
            const key = `${item.type}:${item.id}`;
            if (seen.has(key)) throw incomplete;
            seen.add(key);
            if (item.type !== 2 || (item.attr & 1) || item.title === '已失效视频'
                || !Number.isFinite(item.duration) || item.duration <= 0) continue;
            seconds += item.duration;
            videos++;
        }
        if (seen.size > total || (typeof data.has_more === 'boolean' && data.has_more !== (seen.size < total))) {
            throw incomplete;
        }
        onPage(title, seen.size, total);
        if (seen.size === total) return { seconds, videos, skipped: total - videos };
    }
}
