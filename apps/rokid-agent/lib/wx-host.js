/**
 * 网络、播报与语音识别共用的 wx 宿主模块。
 *
 * 官方写法是 `import wx from 'wx'`（只有 default 导出）。这里用动态 import，
 * 是因为同一份 lib 还要在模拟器 / node 单测里跑，那里没有 `wx` 模块；
 * 静态 import 会让整个页面加载失败（白屏）。
 *
 * 首次调用最多等 1500ms。宿主稍后就绪时，后续调用仍能使用 wx。
 */

/** @type {Promise<any> | null} */
let pending = null;
/** @type {any} */
let loaded = null;

/**
 * 加载并缓存 wx 模块。
 *
 * @param {number} [timeoutMs]
 * @returns {Promise<any>} wx 模块；没有则为 null
 */
export function loadWx(timeoutMs = 1500) {
    if (pending) return pending;
    const attempt = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), timeoutMs);
        import('wx')
            .then((m) => (m && (m.default || m)) || null)
            .catch(() => null)
            .then((mod) => {
                clearTimeout(timer);
                if (pending === attempt) {
                    loaded = mod;
                    pending = Promise.resolve(mod);
                }
                resolve(mod);
            });
    });
    pending = attempt;
    return attempt;
}

/**
 * 已加载好的 wx（同步读取；还没加载完或没有 wx 时为 null）。
 *
 * @returns {any}
 */
export function wxNow() {
    return loaded;
}

/**
 * 仅供测试：注入一个假的 wx（传 undefined 则恢复成「未加载」）。
 *
 * @param {any} [mod]
 */
export function __setWxForTest(mod) {
    if (mod === undefined) {
        pending = null;
        loaded = null;
        return;
    }
    loaded = mod;
    pending = Promise.resolve(mod);
}
