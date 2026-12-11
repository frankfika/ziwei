/**
 * 镜腿输入契约层 —— 把 Rokid Glasses 的按键事件翻译成页面动作。
 *
 * 依据（2026-12 按官方 AIUI 文档重做，见 yodaos-project/AIUI · references/events.md）：
 *
 *   | event.code  | 含义         | 宿主在 onKeyUp 之后的默认行为          |
 *   |-------------|--------------|----------------------------------------|
 *   | Backspace   | 返回（双击） | 返回上一级；没有上一级就请求关闭智能体 |
 *   | ArrowUp/Down| 滑动         | 沿导航路径移动 / 滚动根视图            |
 *   | Enter       | 确认（单击） | 进入导航模式 / 激活当前目标            |
 *   | GlobalHook  | 触到镜腿     | 无                                     |
 *
 * 官方对 GlobalHook 的口径是：它只是「碰到镜腿」的信号，
 * **区分确认与返回要用 Enter / Backspace，不要用 GlobalHook**。
 * 真机上一次滑动的开头同样会先来一个 GlobalHook，
 * 旧版本把「GlobalHook + 300ms 无方向键」当成确认 —— 方向键晚到一点（实测 100~300ms）
 * 就会「滑一下却触发了确认」，双击也会先误触一次确认。
 * 11-11 那次商店驳回（焦点切换 / arrow 滑动 / global hook）就是这层出的问题。
 *
 * 所以现在的契约很简单，也没有任何定时器：
 *   1. **GlobalHook 不产生动作**（页面可以拿它做「按下了」的即时反馈，仅此而已）；
 *   2. **Enter = 确认**，**Backspace = 返回** —— 一次物理操作只执行一次（按下/抬起配对）；
 *   3. **一次滑动 = 一档**：真机一次滑动会连发 2~3 个方向键
 *      （前滑 Right+Down，后滑 Left(+Left)+Up，到达顺序不保证），
 *      第一个方向键决定方向，同一组里其余的方向键全部吸收；
 *   4. 「要不要 preventDefault」由页面决定（见 index.ink 的 `_feedKey`）：
 *      页面自己处理了的键在 onKeyUp 里接管；**盘面页的返回键不接管**，
 *      交给宿主默认行为退出智能体 —— 这是 Rokid 上「双击返回」的统一约定。
 *
 * 纯函数 + 显式状态：不依赖 AIUI 运行时，可以在 node 里直接单测。
 */

/* ------------------------------------------------------------------ *
 * 动作
 * ------------------------------------------------------------------ */

/** 页面动作（与硬件键值解耦） */
export const ACTION = Object.freeze({
    UP: 'up',
    DOWN: 'down',
    LEFT: 'left',
    RIGHT: 'right',
    CONFIRM: 'confirm',
    BACK: 'back',
    /** 触到镜腿（GlobalHook）。**不产生页面动作**，只用于即时反馈 / 日志。 */
    TEMPLE: 'temple'
});

/** 动作 → 界面上的一个字（调试行用，省地方） */
export const ACTION_GLYPH = Object.freeze({
    [ACTION.UP]: '↑',
    [ACTION.DOWN]: '↓',
    [ACTION.LEFT]: '←',
    [ACTION.RIGHT]: '→',
    [ACTION.CONFIRM]: '确认',
    [ACTION.BACK]: '返回',
    [ACTION.TEMPLE]: '镜腿'
});

/* ------------------------------------------------------------------ *
 * 时序参数
 * ------------------------------------------------------------------ */

export const TEMPLE_DEFAULTS = Object.freeze({
    /**
     * 一次滑动的「组」窗口：从这一组最后一个方向键事件算起，
     * 这么久之内到达的方向键（任意方向、按下或抬起）都算同一次滑动。
     * 真机一组键基本同时到达；两次真实滑动之间远大于这个值。
     */
    swipeGroupMs: 250,
    /** 一组滑动最长持续多久（防止连续快速滑动被无限合并成一档） */
    swipeGroupMaxMs: 600,
    /** 同一个键按下后，多久之内的抬起算「配对的抬起」（不重复执行） */
    pairWindowMs: 1500,
    /** 确认 / 返回的防抖：这么近的两次只算一次（宿主偶发重复投递） */
    debounceMs: 350
});

/** 方向是不是「往前一档」（Right / Down） */
export function isForward(action) {
    return action === ACTION.RIGHT || action === ACTION.DOWN;
}

/** 是不是方向动作 */
export function isDirection(action) {
    return (
        action === ACTION.UP ||
        action === ACTION.DOWN ||
        action === ACTION.LEFT ||
        action === ACTION.RIGHT
    );
}

/* ------------------------------------------------------------------ *
 * 归一化
 * ------------------------------------------------------------------ */

/** 标准 code / key → 动作 */
const CODE_MAP = {
    ArrowUp: ACTION.UP,
    ArrowDown: ACTION.DOWN,
    ArrowLeft: ACTION.LEFT,
    ArrowRight: ACTION.RIGHT,
    Up: ACTION.UP,
    Down: ACTION.DOWN,
    Left: ACTION.LEFT,
    Right: ACTION.RIGHT,
    Enter: ACTION.CONFIRM,
    NumpadEnter: ACTION.CONFIRM,
    Return: ACTION.CONFIRM,
    Backspace: ACTION.BACK,
    Escape: ACTION.BACK,
    BrowserBack: ACTION.BACK,
    GlobalHook: ACTION.TEMPLE
};

/** 数字 keyCode → 动作（真机上报 keyCode 而不是 code 时的兜底） */
const KEYCODE_MAP = {
    8: ACTION.BACK,
    10: ACTION.CONFIRM,
    13: ACTION.CONFIRM,
    27: ACTION.BACK,
    37: ACTION.LEFT,
    38: ACTION.UP,
    39: ACTION.RIGHT,
    40: ACTION.DOWN
};

/**
 * 把一个按键事件归一化成页面动作。
 *
 * 判定顺序：`code` → `key` → 数字 `keyCode`。
 * 三者都认，是因为真机上报哪个字段**没有公开承诺**，
 * 而「认不出来」在眼镜上等于「这个键彻底失灵」，不能赌。
 *
 * @param {{code?: string, key?: string, keyCode?: number} | null | undefined} event
 * @returns {string | null} 动作；认不出来返回 null
 */
export function normalizeKey(event) {
    if (!event) return null;

    const code = typeof event.code === 'string' ? event.code : '';
    if (code && CODE_MAP[code]) return CODE_MAP[code];

    const key = typeof event.key === 'string' ? event.key : '';
    if (key && CODE_MAP[key]) return CODE_MAP[key];

    const kc = Number(event.keyCode);
    if (Number.isFinite(kc) && KEYCODE_MAP[kc]) return KEYCODE_MAP[kc];

    return null;
}

/**
 * 事件的原始标识（调试行用）。
 *
 * 真机上报的到底是什么字段，只有真机能回答（DEVICE-CHECKLIST §1.5 T2）。
 * 把原始值显示出来，上机第一分钟就能看到答案，不必靠猜。
 *
 * @param {{code?: string, key?: string, keyCode?: number} | null | undefined} event
 * @returns {string}
 */
export function rawKeyLabel(event) {
    if (!event) return '';
    if (typeof event.code === 'string' && event.code) return event.code;
    if (typeof event.key === 'string' && event.key) return event.key;
    if (event.keyCode != null && Number.isFinite(Number(event.keyCode))) {
        return String(event.keyCode);
    }
    return '';
}

/* ------------------------------------------------------------------ *
 * 输入路由
 * ------------------------------------------------------------------ */

/**
 * 创建输入路由。
 *
 * `feed(action, phase)` 同步返回这次应当执行的动作（或 null = 吸收）。
 * 方向动作只返回 `ACTION.RIGHT`（下一档）或 `ACTION.LEFT`（上一档）两种，
 * 页面不必再关心配对键。
 *
 * @param {{ now?: () => number, swipeGroupMs?: number, swipeGroupMaxMs?: number,
 *           pairWindowMs?: number, debounceMs?: number }} [opts]
 */
export function createInputRouter(opts = {}) {
    const swipeGroupMs = opts.swipeGroupMs ?? TEMPLE_DEFAULTS.swipeGroupMs;
    const swipeGroupMaxMs = opts.swipeGroupMaxMs ?? TEMPLE_DEFAULTS.swipeGroupMaxMs;
    const pairWindowMs = opts.pairWindowMs ?? TEMPLE_DEFAULTS.pairWindowMs;
    const debounceMs = opts.debounceMs ?? TEMPLE_DEFAULTS.debounceMs;
    const now = typeof opts.now === 'function' ? opts.now : () => Date.now();

    /** 每个键「按下已执行、等抬起」的时刻 */
    const downAt = new Map();
    /** 每个键上次执行的时刻（防抖） */
    const firedAt = new Map();

    /** 当前滑动组：开始时刻 / 最后一个事件时刻 */
    let groupStart = -Infinity;
    let groupLast = -Infinity;

    /**
     * 确认 / 返回：按下就执行，配对的抬起吸收；只有抬起没有按下（宿主只报 keyup）也执行一次。
     */
    function pressOnce(action, phase, ts) {
        if (phase === 'down') {
            downAt.set(action, ts);
        } else {
            const d = downAt.get(action);
            downAt.delete(action);
            if (d !== undefined && ts - d <= pairWindowMs) return null; // 配对的抬起
        }
        const last = firedAt.get(action);
        if (last !== undefined && ts - last < debounceMs) return null;
        firedAt.set(action, ts);
        return action;
    }

    function direction(action, ts) {
        const inGroup =
            ts - groupLast <= swipeGroupMs && ts - groupStart <= swipeGroupMaxMs;
        groupLast = ts;
        if (inGroup) return null;
        groupStart = ts;
        return isForward(action) ? ACTION.RIGHT : ACTION.LEFT;
    }

    return {
        /**
         * @param {string | null} action normalizeKey 的结果
         * @param {'down' | 'up'} phase
         * @returns {string | null}
         */
        feed(action, phase) {
            if (!action) return null;
            const ts = now();
            if (action === ACTION.TEMPLE) return null;
            if (isDirection(action)) return direction(action, ts);
            if (action === ACTION.CONFIRM || action === ACTION.BACK) {
                return pressOnce(action, phase, ts);
            }
            return null;
        },

        /** 兼容旧接口：已经没有挂起的定时器 */
        cancel() {}
    };
}
