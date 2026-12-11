<script def>
{
    "navigationBarTitleText": "紫微星盘",
    "description": "紫微斗数命盘助手。戴上眼镜说出生辰就能排出十二宫命盘。转头或滑动镜腿选宫，单击解读这一宫，滑到中宫单击切换运限层，双击返回；对话页可以开口提问，说的是生辰就重排盘，说的是问题就追问；盘面始终留在屏幕上方，不会被弹窗顶掉。",
    "schema": {
        "data": {
            "type": "object",
            "properties": {
                "year": {
                    "type": "integer",
                    "description": "公历年，例如 1990。"
                },
                "month": {
                    "type": "integer",
                    "description": "公历月 1-12。"
                },
                "day": {
                    "type": "integer",
                    "description": "公历日 1-31。"
                },
                "hour": {
                    "type": "integer",
                    "description": "时辰序号 0-11：子=0 丑=1 寅=2 卯=3 辰=4 巳=5 午=6 未=7 申=8 酉=9 戌=10 亥=11。"
                },
                "gender": {
                    "type": "string",
                    "enum": ["male", "female"],
                    "description": "性别。"
                },
                "name": {
                    "type": "string",
                    "description": "称呼，仅展示用。"
                }
            },
            "required": ["year", "month", "day", "hour", "gender"]
        }
    },
    "disableScroll": true
}
</script>

<script setup>
import {
    buildBoard,
    markActive,
    cellAt,
    stepRing,
    dimensionOfPalace,
    speakableStars,
    DIMENSION_LABELS,
    RING_ORDER,
    shortPalaceName
} from '../../lib/chart-layout.js';
import {
    ACTION,
    createInputRouter,
    isDirection,
    isForward,
    normalizeKey,
    rawKeyLabel
} from '../../lib/temple-input.js';
import {
    TIME_LAYER_NAMES,
    buildTimeLayers,
    focusFromQuestion,
    fortuneSiHuaText,
    nextLayerKey
} from '../../lib/time-layer.js';
import { resolveChart } from '../../lib/chart-source.js';
import { HOUR_LABELS } from '../../lib/birth-parser.js';
import { requestReading, requestAsk } from '../../lib/api.js';
import { latestProfile, upsertProfile, loadProfiles, initStorage } from '../../lib/storage.js';
import { canTypeText } from '../../lib/host-caps.js';
import { resolveInitialBirth } from '../../lib/birth-source.js';
import { speak, stopSpeaking } from '../../lib/tts.js';
import { loadWx } from '../../lib/wx-host.js';
import { createCursorState, createTiltState, updateCursor, updateTilt } from '../../lib/head-cursor.js';
import { parseBirthFromSpeech } from '../../lib/birth-parser.js';
import {
    canListen,
    listenOnce,
    listenContinuous,
    cancelListen,
    withTimeout,
    VOICE_HARD_TIMEOUT
} from '../../lib/voice-input.js';
import {
    TURN_KIND,
    MAX_TURNS,
    SUGGESTIONS,
    palaceQuestion,
    normalizeQuestion,
    summarize,
    createTurn,
    appendTurn,
    indexOfTurn,
    viewTurns,
    viewRows,
    digestOf,
    nextSuggestionIndex
} from '../../lib/chat-store.js';

/*
 * ── 模板里的注释一律不许留（2026-11-13 真实运行时实测） ──────────
 *
 * ink 的模板解析器**不认 HTML 注释**。
 * 实测：注释里只要出现尖括号标签，解析器就会把它当成**真元素**，
 * 于是注释的正文被当成普通文字**渲染到屏幕上** ——
 * 用户在对话页第一眼看到的是开发者写给自己的说明文字。
 * （单行且不含尖括号的注释没炸，但不值得赌。）
 *
 * ⇒ 模板（页面标签之后）里**一条注释都不放**；
 *   要解释的地方写在这里，或者写进 `lib/` 里的源文件。
 *
 * ⚠️ 这段说明里也**不许**写出模板标签的字面量 ——
 * 回归用「从页面标签切到结束标签」来定位模板，
 * 注释里写出同样的字面量会把切出来的范围搞错。
 *
 * ── 会话流为什么是「一维渲染行」 ──────────────────────────────
 * `viewRows()` 把每一轮摊平成若干行（标注行 / 问题 / 小标题 / 正文段 / 列表项），
 * 每行一个文本节点，模板只用**一层** `ink:for`。
 * 为什么不用「轮次里再套段落」：ink 的 `ink:for` 嵌套没有把握，
 * 一维列表只依赖一层 —— 能确定的才写进页面。
 * 顺带解决两件事：正文按段落分行（ink 的文本节点不认换行符），
 * 以及最新一轮在最上（滚动区只有 256px，正序的话用户看不到刚到的答案）。
 */

/**
 * 屏幕形态 —— **不再是「一个页面 + 三个互斥弹窗」**。
 *
 * ⚠️ 这次重做要解决的核心问题（用户视角）：
 * 之前的版本里，解读页和追问页都是 `width:480px; height:352px` 的**整屏替换**，
 * 于是「看盘 → 看解读 → 看追问」变成三个互斥的全屏页：
 *  · 盘面在回答时整个消失，用户不知道自己问的是哪一宫；
 *  · 问答只有一轮，问完就覆盖，上下文看不见；
 *  · 没有输入框，用户只能从 4 条预设里挑 —— 这不是对话，是查表。
 *
 * 现在改成**两个屏 + 一个录入浮层**：
 *  · `board` —— 盘面页。十二宫图 + **中宫常驻对话摘要**（最近一问一答）。
 *  · `chat` —— 对话页。顶部是盘面缩略带（保住「我在看哪」），下面是**会话流**。
 *  · `input` —— 生辰录入浮层（一次性流程，可以整屏）。
 *
 * 盘面**永远可见**是这一版的硬要求：单绿 480×352 上，看得见上下文比看得全重要。
 */
const SCREEN = Object.freeze({
    BOARD: 'board',
    CHAT: 'chat',
    INPUT: 'input'
});

/**
 * 长文本的滚动步长（像素）。
 *
 * 为什么自己管滚动：宿主给方向键的默认行为是「滚动根视图」，
 * 而根视图是固定 480×352 + overflow:hidden，滚不动；
 * 页面接管方向键之后（preventDefault），scroll-view 更不会被宿主带动。
 * 长文本不自己翻页，用户就永远读不完一整段回答。
 *
 * ⚠️ **为什么是 120 而不是 60**（2026-11-14 缺陷 B）：
 * 一段解读有 30~38 个渲染行，一屏只放得下约 13 行。
 * 60px ≈ 2.4 行 ⇒ 读完一整轮要滑 **十几次** —— 用户会以为滑不动。
 * 120px ≈ 5 行 ⇒ 读完一整轮 4~5 次就够，手感接近「翻页」。
 */
const SCROLL_STEP_PX = 120;

/** 对话页正文区的可视高度（480×352 减去顶栏与底条，估值） */
const CHAT_VIEWPORT_PX = 250;

/**
 * 估算会话流渲染行的总高度（像素），用来给滚动设上限。
 * 与 <style> 里的 .turn-q / .turn-p / .turn-h / .turn-li 尺寸对应：
 * 正文 16px 字、24px 行高，一行约 26 个汉字。
 *
 * @param {Array<{ cls: string, text: string }>} rows
 * @returns {number}
 */
function estimateRowsHeight(rows) {
    let h = 0;
    for (const r of rows || []) {
        const text = (r && r.text) || '';
        const cls = (r && r.cls) || '';
        const lines = Math.max(1, Math.ceil(text.length / 26));
        if (cls.indexOf('turn-h') === 0) h += lines * 22 + 12;
        else h += lines * 24 + 8;
    }
    return h + 24;
}

export default {
    data: {
        ready: false,
        needInput: false,
        /** 当前屏：board / chat / input */
        screen: 'board',
        cells: [],
        center: {
            yinYangGender: '',
            mingZhu: '',
            shenZhu: '',
            wuxingJuName: '',
            lunarText: '',
            pillarsText: '',
            currentAge: 0
        },
        selectedBranch: 0,
        selectedName: '',
        /** 当前时间层：natal / daxian / liunian / liuyue */
        layerKey: 'natal',
        /** 当前层标题（例：大限 32–41 岁） */
        layerTitle: '本命盘',
        /** 当前层补充（运限层=本层命宫落位） */
        layerSub: '',
        /** 当前层四化（运限层才有） */
        layerExtra: '',
        /** 选中宫在本层的宫名（运限层才有） */
        layerRole: '',
        /** 运限层是否可用（端侧引擎没加载时不可用） */
        layersReady: false,
        sourceLabel: '',
        /**
         * 盘面页的焦点停在**中宫**（「切换运限层」那一格）。
         * 焦点环 = 外圈十二宫 + 中宫：辰 → 中宫 → 巳，单击中宫就换一层。
         */
        centerFocus: false,
        /** 状态行（端侧计算 / 正在听 / 正在推演） */
        statusLine: '',
        /** 盘面页中宫的状态行（只有计算来源 + 瞬时状态，不带诊断信息） */
        centerStatus: '',
        /**
         * 瞬时状态（正在听 / 正在推演 / 没听清）。
         *
         * ⚠️ 为什么要单独一个字段：
         * 盘面页的状态行是**诊断行**（传感器通道 + 计算来源 + 最近按键），
         * 对话页页脚是**用户行**（计算来源 + 瞬时状态）——
         * 两者内容不同，但都由同一份瞬时状态驱动。
         */
        transient: '',
        /** 对话页页脚的状态行（不含诊断信息） */
        footStatus: '',
        /** 对话页底条那一行里跟在免责后面的引文标注（自带前导分隔符，没有就是空串） */
        footCite: '',
        /**
         * 示例盘标注。
         *
         * 拿不到任何出生信息时会先亮一张内置示例盘（见 lib/birth-source.js），
         * 这一行必须告诉用户「这不是你的盘」——否则会被误读成算错了。
         */
        demoLabel: '',
        /**
         * 「时辰按午时估算」标注。
         *
         * 用户说不出时辰是常态（他自己多半也不知道），所以缺时辰时按午时兜底排盘，
         * 但**必须明示** —— 时辰决定命宫落点，静默兜底等于给出一张看起来很真的错盘。
         */
        hourNote: '',
        /** 示例盘 / 时辰估算的合并文案 */
        noticeLabel: '',

        /* ---- 盘面页（中宫 = 常驻对话区） ---- */
        /** 焦点行：当前宫（改版后只留一个宫名）；排盘完成前是加载提示 */
        focusLine: '正在排盘……',
        /** 中宫是否处于焦点（模板不写三元表达式，用现成的 class 字段） */
        centerClass: '',
        /** 中宫最后一行：状态 + 操作提示 */
        centerFoot: '',
        /** 焦点副信息行：层（本命 · 大限 32-41 岁）+ 示例盘 / 时辰标注，合成一行 */
        focusSub: '',
        /** 焦点详情行：命主身主（本命层）/ 本层落位与四化（运限层） */
        focusDetail: '',
        /** 最近一问（摘要） */
        digestQuestion: '',
        /** 最近一答（摘要）；等待中显示「正在推演……」 */
        digestAnswer: '',
        /** 还没有任何对话时的引导语 */
        digestLead: '说出生辰，或直接问我',

        /* ---- 对话页 ---- */
        /** 会话流视图模型 */
        chatTurns: [],
        /** 会话流 → 扁平的渲染行（模板只用这一层） */
        chatRows: [],
        /** 会话流为空 */
        chatEmpty: true,
        /** 对话页空态的标题（示例盘时改成「先说说你的生辰」） */
        chatEmptyTitle: '你可以问我这张盘的任何事',
        /** 会话流滚动位置 */
        chatScrollTop: 0,
        /** 顶部盘面缩略带 */
        stripCells: [],
        /** 建议语（不依赖语音的兜底路径） */
        suggestions: SUGGESTIONS,
        suggestionIndex: 0,
        /** 当前这条建议语（盘面页中宫 + 对话页常驻展示「试试问：…」） */
        suggestionText: SUGGESTIONS[0],
        /**
         * 建议语做成**可点的固定四条**（2026-11-14 交互重构）。
         *
         * ⚠️ 之前这四条是用 `ink:for` 循环渲染的**纯 `<text>`** —— **点不了**。
         * 用户在模拟器里看着像按钮却按不动，只能靠猜（这正是「界面让人迷惑」的根源）。
         *
         * ⚠️ 为什么是四个独立字段、而不是循环 + `data-*` 传下标：
         * ink 的 `data-*` 读取与 `{{arr[0]}}` 下标取值**都没在真机验证过**，
         * 不拿它当赌注 —— 四个固定字段 + 四个处理器，行为完全确定。
         */
        sug0: SUGGESTIONS[0],
        sug1: SUGGESTIONS[1],
        sug2: SUGGESTIONS[2],
        sug3: SUGGESTIONS[3],
        /**
         * 命盘库（**本机最多 20 张**，见 lib/storage.js）。
         *
         * ⚠️ 2026-11-14 之前：存储层早就支持多张盘（`upsertProfile`），
         * 但**界面上没有任何入口**能列出或切换它们 ——
         * 用户只能「说一个生辰换一张盘」，换过的盘再也回不去。
         */
        profilePanel: false,
        /** 命盘库里的盘（视图行） */
        profileRows: [],
        /** 面板里高亮的那一张 */
        profileIndex: 0,
        /** 面板里高亮那一张的文字（单独存一份，模板不碰数组下标） */
        profileCurrent: { id: '', label: '还没有你的盘 —— 说个生辰吧' },
        /** 命盘库里有几张盘 */
        profileCount: 0,
        /**
         * 这个宿主能不能打字（浏览器/模拟器能，眼镜不能）—— 见 lib/host-caps.js。
         *
         * ⚠️ 眼镜上**必须为 false**：眼镜没有键盘，
         * 画面上出现一个打不了字的输入框只会让人反复去点它。
         */
        canType: false,
        /** 打字提问的输入内容 */
        typedText: '',

        /* ---- 通用 ---- */
        /** 当前屏的操作提示（每屏只说一件事） */
        hintLine: '',
        /** 语音录入 */
        voiceHint: '',
        inputHint: '',
        heardText: '',
        errorText: ''
    },

    /* ================================================================ *
     * 生命周期
     * ================================================================ */

    onLoad(query) {
        /**
         * 能不能打字 —— **眼镜上没有键盘**（lib/host-caps.js）。
         *
         * 探测结果决定对话页底部那条「问答入口」区出不出现：
         *  · 有键盘（模拟器 / 电脑）⇒ 给**可点的建议语 + 输入框**；
         *  · 没有键盘（眼镜）⇒ 只给「单击开口问」，**不出现输入框**。
         */
        this.setData({ canType: canTypeText() });
        /** 预先加载 wx 宿主模块（播报 / 网络 / 存储的兼容通道），只加载一次 */
        loadWx();
        /** 镜腿输入路由（lib/temple-input.js）：同步返回动作，没有定时器 */
        this._input = createInputRouter();
        /** 每个动作最近一次是否被页面接管（决定 keyup 时要不要 preventDefault） */
        this._handled = {};
        this._readingCache = null;
        this._citationLabel = '';
        this._lastError = '';
        /** 语音录入代际令牌：取消录入后，迟到的识别结果不得再触发排盘 */
        this._voiceSeq = 0;
        /** 追问代际令牌：回答等待期间用户可能取消，迟到的答案不得落地 */
        this._askSeq = 0;
        /** 解读代际令牌：同上 */
        this._readingSeq = 0;
        this._chartSeq = 0;
        /** 是否正在识别中（防重复触发） */
        this._listening = false;
        /**
         * 当前是不是示例盘（首屏没有生辰时是）。
         * 记在实例上，不靠 `data.noticeLabel` —— setData 是异步落地的。
         */
        this._isDemo = true;
        /** 会话流（最近 MAX_TURNS 轮） */
        this._turns = [];
        /** 给后端的上文（最近 3 轮问答） */
        this._askTurns = [];
        /** 是否有一个追问请求正在等待（防重复提交） */
        this._askLoading = false;
        /** 四个时间层（运限）。端侧引擎不可用时全是 null。 */
        this._layers = null;
        /** 运限层是否可用 */
        this._layersReady = false;

        /**
         * 出生参数三级兜底：对话流入参 → 本机存档 → 内置示例盘。
         *
         * 模拟器没有麦克风，`startRecognition` 永远拿不到文本 —— 之前页面因此
         * 永远停在「说出你的生辰」浮层，盘面一次都出不来（2026-11-07 实测）。
         * 所以第三级是**必须的**，不是兜底装饰。
         */
        /**
         * ⚠️ 2026-11-14：**读盘前必须等存储层就位**。
         *
         *   眼镜端没有 `localStorage`，命盘库住在 `wx.getStorageSync` 里；
         *   而 `wx` 是**动态 import 的模块**，得等它 import 完才读得到。
         *   所以这一段挂在 `initStorage()` 的 `.then()` 里 —— 读盘一定在存储就位之后。
         *
         *   `initStorage()` 自带 1500ms 超时：万一 wx 卡住，最坏是回示例盘，不是白屏。
         */
        initStorage().then(() => {
            if (this._chartSeq !== 0) return;
            this.setData({ profileCount: (loadProfiles() || []).length });
            const { birth, demo } = resolveInitialBirth(query, latestProfile());
            this._chart(birth, { demo, persist: !demo });
        });
    },

    onReady() {
        this._viewReady = true;
        this._startHeadInput();
    },

    onShow() {
        this._hidden = false;
        this._startHeadInput();
    },

    onHide() {
        this._hidden = true;
        this._stopHeadInput();
        /** 眼镜摘下 / 切到后台：停掉识别与播报，作废迟到的识别结果 */
        this._voiceSeq += 1;
        this._listening = false;
        cancelListen();
        stopSpeaking();
    },

    onUnload() {
        this._viewReady = false;
        this._stopHeadInput();
        this._chartSeq += 1;
        /** 作废一切挂起的语音识别 / 回答响应 */
        this._voiceSeq += 1;
        this._askSeq += 1;
        this._readingSeq += 1;
        this._listening = false;
        cancelListen();
        stopSpeaking();
    },

    /* ================================================================ *
     * 按键
     * ================================================================ */

    /**
     * 按键**按下**：方向键在这里就执行（即时反馈）。
     * 官方：onKeyDown 用于即时反馈，宿主默认行为在 onKeyUp 之后执行。
     */
    onKeyDown(event) {
        this._feedKey(event, 'down');
    },

    /**
     * 按键**抬起**：页面接管了的键在这里 `preventDefault()`。
     *
     * ⚠️ 盘面页的返回键（Backspace）**不接管** —— 交给宿主默认行为退出智能体。
     */
    onKeyUp(event) {
        this._feedKey(event, 'up');
    },

    /**
     * 按键统一入口：归一化 → 输入路由 → 分发 → （keyup）决定是否接管默认行为。
     *
     * @param {Object} event 宿主派发的按键事件（读 event.code）
     * @param {'down' | 'up'} phase
     */
    _feedKey(event, phase) {
        const action = normalizeKey(event);
        if (!action) return;

        const emitted = this._input.feed(action, phase);
        let handled;
        if (emitted) {
            handled = this._dispatchKey(emitted) !== false;
            this._handled[action] = handled;
        } else {
            /** 被吸收的键（配对的抬起 / 同一次滑动里的其余方向键）沿用这一组的接管决定 */
            handled = this._handled[action] !== undefined ? this._handled[action] : action !== ACTION.BACK;
        }

        if (phase === 'up' && handled && action !== ACTION.TEMPLE && typeof event.preventDefault === 'function') {
            try {
                event.preventDefault();
            } catch (err) {
                /* 宿主不支持就算了 */
            }
        }

        console.info(
            `[ziwei-agent] key ${phase} ${rawKeyLabel(event) || '-'} → ${emitted || '（吸收）'}` +
                (phase === 'up' ? (handled ? ' 接管' : ' 交给宿主') : '')
        );
    },

    /**
     * 动作分发 —— 页面交互的唯一入口。
     *
     * 每屏只有三个动作，全部是 Rokid 眼镜的通用手势：
     *
     * | 手势 | 盘面页 | 对话页 | 录入页 |
     * |---|---|---|---|
     * | 滑动 | 沿外圈换宫（经过中宫） | 翻正文 | — |
     * | 单击（Enter） | 解读这一宫 / 中宫=切运限层 | 开口问（失败的一轮=重试） | 开始识别 |
     * | 双击（Backspace） | 退出（宿主默认） | 回盘面 | 回盘面 |
     *
     * @param {string} action
     * @returns {boolean} false = 页面没接管，交给宿主默认行为
     */
    _dispatchKey(action) {
        const screen = this.data.screen;

        if (screen === SCREEN.INPUT) {
            if (action === ACTION.CONFIRM) this._startVoiceInput();
            else if (action === ACTION.BACK) return this._closeInput();
            return true;
        }

        if (screen === SCREEN.CHAT) {
            if (this.data.profilePanel && action === ACTION.BACK) {
                this.setData({ profilePanel: false, profileRows: [] });
            } else if (action === ACTION.BACK) this._goBoard();
            else if (action === ACTION.CONFIRM) this._chatConfirm();
            else if (isDirection(action)) this._scrollChat(isForward(action) ? 1 : -1);
            return true;
        }

        if (isDirection(action)) {
            this._stepPalace(isForward(action) ? 1 : -1);
            return true;
        }
        if (action === ACTION.CONFIRM) {
            if (this.data.centerFocus) this._cycleLayer(1);
            else this._askPalace();
            return true;
        }
        /** 盘面页返回 = 退出智能体：不接管，交给宿主默认行为 */
        return false;
    },

    /* ================================================================ *
     * 排盘
     * ================================================================ */

    /**
     * 出生参数解析已抽到 lib/birth-source.js（resolveInitialBirth）。
     * 抽出来是为了能被单测直接跑 —— 页面模板里的方法在 node 里测不了。
     */

    async _chart(birth, opts = {}) {
        const seq = ++this._chartSeq;
        this._readingSeq += 1;
        this._askSeq += 1;
        this._voiceSeq += 1;
        this._listening = false;
        cancelListen();
        const demo = opts.demo === true;
        /**
         * 换盘必清：解读缓存、引文标注、会话流、追问上下文都是**上一张盘**的，
         * 不清掉用户会读到旧人的解读（缓存按维度命中，新盘照中）。
         */
        this._readingCache = null;
        this._citationLabel = '';
        this._askTurns = [];
        this._turns = [];
        this._askLoading = false;
        this.setData({ ready: false, errorText: '' });
        try {
            const result = await resolveChart(birth);
            if (seq !== this._chartSeq) return;
            const board = buildBoard(result.chart);
            const mingBranch =
                result.chart && typeof result.chart.mingGongBranch === 'number'
                    ? result.chart.mingGongBranch
                    : 0;

            this._chartJson = result.chart;
            this._birth = birth;
            this._isDemo = demo;

            /**
             * 运限层：端侧引擎才算得出（引擎已打包进 assets/engine.js）。
             * 走服务端兜底时 engine 为 null → 运限层整体不可用，
             * 界面退成「只有本命盘」，和传感器失效时同款的降级。
             */
            this._layers = buildTimeLayers(result.chart, result.engine);
            this._layersReady = Boolean(
                result.engine && (this._layers.daxian || this._layers.liunian || this._layers.liuyue),
            );

            /**
             * 示例盘**不写本机命盘库** —— 否则下次启动它会被当成「用户自己的盘」读回来，
             * 用户说了自己的生辰却看到别人的盘。
             */
            if (opts.persist !== false) {
                upsertProfile(birth);
            }

            const layerView = this._layerView('natal', board.center);

            /**
             * 示例盘标注 + 时辰估算标注（合并成一行）。
             */
            const hourNote = !demo && birth && birth.hourEstimated ? '时辰按午时估算' : '';
            const demoLabel = demo ? '示例盘　说话换成你的生辰' : '';
            const noticeLabel = [demoLabel, hourNote].filter(Boolean).join('　');

            console.info(
                '[ziwei-agent] 盘面来源=' + result.source +
                ' 运限层可用=' + this._layersReady +
                ' 示例盘=' + demo +
                ' 时辰估算=' + hourNote
            );

            this.setData({
                ready: true,
                needInput: false,
                /**
                 * 关掉生辰录入页。
                 *
                 * ⚠️ 这里以前**漏了**，后果是：用户说完生辰 → 解析成功 → 排盘成功，
                 * 但录入页还盖在盘面上；录入页态下按返回键会退出智能体，
                 * 于是用户**永远看不到自己刚排出来的盘**，只能退出重开。
                 * 眼镜上没有别的出口 —— 模拟器没有麦克风，这条路径以前从没被跑到过。
                 */
                screen: SCREEN.BOARD,
                centerFocus: false,
                cells: markActive(board.cells, mingBranch),
                center: board.center,
                selectedBranch: mingBranch,
                selectedName: (cellAt(board.cells, mingBranch) || {}).name || '命宫',
                layerKey: 'natal',
                layerTitle: layerView.layerTitle,
                layerSub: layerView.layerSub,
                layerExtra: layerView.layerExtra,
                layerRole: '',
                layersReady: this._layersReady,
                sourceLabel: result.source === 'device' ? '端侧计算' : '服务端计算',
                demoLabel,
                hourNote,
                noticeLabel
            });
            /**
             * 状态行单独重算 —— 这一刻 `data.sourceLabel` 还是旧值
             * （setData 是异步落地的），所以把来源显式传进去。
             */
            this._refreshStatus('', result.source === 'device' ? '端侧计算' : '服务端计算');
            this._syncChat();
        } catch (err) {
            if (seq !== this._chartSeq) return;
            console.info(
                '[ziwei-agent] 排盘失败：',
                err && err.message ? err.message : String(err)
            );
            /**
             * 排盘失败 → 进生辰录入页，让用户重来一次。
             *
             * ⚠️ 这里**不能白屏**（社区实战铁律）：
             * 「不管在线接口成不成，页面永远必须有内容出」。
             * 所以失败分支必须落到一个用户还能操作的界面上，
             * 而不是停在空盘面。
             */
            this._openInput();
            this.setData({
                ready: true,
                errorText: '排盘失败，请重新说出生辰。'
            });
        }
    },

    /* ================================================================ *
     * 时间层（运限）
     * ================================================================ */

    /**
     * 某一层的展示字段。
     *
     * 本命层与运限层的中宫行**结构一致**，用户切换时视线不用重新找位置。
     *
     * @param {string} key
     * @param {Object} [center] 本命盘中宫信息（首次排盘时 data 里还是空的，必须显式传）
     * @returns {{ layerTitle: string, layerSub: string, layerExtra: string }}
     */
    _layerView(key, center) {
        const info = center || this.data.center || {};
        const layer = this._layers ? this._layers[key] : null;
        if (key === 'natal' || !layer) {
            return {
                layerTitle: '本命盘',
                layerSub: `${info.yinYangGender || ''}　${info.wuxingJuName || ''}`.trim(),
                layerExtra: info.lunarText || ''
            };
        }
        return {
            layerTitle: layer.label,
            layerSub: layer.mingPalaceName ? `本层命宫落 ${layer.mingPalaceName}` : '',
            layerExtra: fortuneSiHuaText(layer)
        };
    },

    /**
     * 切到某一层：重画盘面（运限四化标记 + 运限宫名小标）+ 更新中宫。
     *
     * @param {string} key
     */
    _applyLayer(key) {
        const chart = this._chartJson;
        if (!chart) return;
        const layer = this._layers ? this._layers[key] : null;
        const fortune = key === 'natal' ? null : layer;
        const board = buildBoard(chart, fortune);
        const branch = this.data.selectedBranch;
        const view = this._layerView(key, board.center);
        const cell = cellAt(board.cells, branch);

        this.setData({
            cells: markActive(board.cells, this.data.centerFocus ? -1 : branch),
            layerKey: key,
            layerTitle: view.layerTitle,
            layerSub: view.layerSub,
            layerExtra: view.layerExtra,
            selectedName: cell ? cell.name : this.data.selectedName,
            layerRole: fortune && cell ? (cell.fortuneShort || '') : ''
        });

        this._syncChat();
        // 切层给一句语音：眼镜上用户不一定盯着看，得让他知道自己在哪一层。
        speak(view.layerTitle || TIME_LAYER_NAMES[key] || '');
    },

    /**
     * 切时间层。
     *
     * 入口：盘面焦点停在**中宫**时单击（双击是 Rokid 通用的「返回」，不再占用）。
     * 只向前循环：本命 → 大限 → 流年 → 流月 → 本命。
     */
    _cycleLayer(delta) {
        if (!this._layersReady) return;
        const next = nextLayerKey(this.data.layerKey, delta, (k) => {
            if (k === 'natal') return true;
            const layer = this._layers ? this._layers[k] : null;
            return Boolean(layer);
        });
        if (next && next !== this.data.layerKey) this._applyLayer(next);
    },

    /* ================================================================ *
     * 提示文案
     * ================================================================ */

    /**
     * 当前屏的操作提示 —— **每屏只说一件事**。
     *
     * 之前只有盘面态一句 `navHint`，切到别的屏就没提示了，
     * 用户只能靠猜。现在每一屏都有一句，且只列这一屏能做的动作。
     *
     * @returns {string}
     */
    _hintFor(screen) {
        if (screen === SCREEN.INPUT) return this.data.inputHint;
        /**
         * ⚠️ 对话页的滑动语义在 2026-11-14 改过一次（缺陷 B）：
         *
         * **旧口径**「向前滑动看更早」—— 把滑动说成「翻会话流」。
         * 但用户真正的痛点是**当前这一轮的长正文读不完**：
         * 一轮解读 30~38 个渲染行、一屏只放得下 13 行，
         * 而对话页**没有第二个入口**去看溢出部分 ⇒ 看着就像「内容被吞了」。
         *
         * **新口径**「滑动看正文」—— 滑动就是滚动当前看到的文字，
         * 不再把它说成「翻会话流」这个用户没概念的功能。
         *
         * ⚠️ 方向：真机前滑 = `Right`+`Down` ⇒ `isForward` 为真
         * ⇒ 滚动量 +1 ⇒ 往下。会话流是**倒序**的（最新在最上），
         * 往下 = 先看完最新这一轮的后半段，再看到更早的一轮。
         */
        if (screen === SCREEN.CHAT) return '滑动看正文　单击开口问　双击返回';
        if (this.data.centerFocus) return '单击切换运限层　双击退出';
        return '滑动选宫　单击解读　双击退出';
    },

    /**
     * 重算状态行（计算来源 + 瞬时状态），盘面中宫与对话页底条共用。
     *
     * @param {string} [extra] 瞬时状态（正在听 / 正在推演 / 没听清）；不给就沿用 data 里的
     * @param {string} [sourceOverride] 计算来源（排盘那一刻 data 里还是旧值）
     * @returns {void}
     */
    _refreshStatus(extra, sourceOverride) {
        const t = extra !== undefined ? extra : this.data.transient || '';
        const source = sourceOverride !== undefined ? sourceOverride : this.data.sourceLabel;
        const status = [source, t].filter(Boolean).join('　');
        this.setData({
            transient: t,
            statusLine: status,
            footStatus: status,
            centerStatus: status,
            centerFoot: [status, this._hintFor(this.data.screen)].filter(Boolean).join(' · ')
        });
    },

    /**
     * 焦点行：**只留一个宫名**。
     *
     * ⚠️ 改版前这里是「宫名　层名」挤在一行（例：`命宫　本命盘`），
     * 15px 粗体一行塞两个信息，在 240px 宽的中宫里又长又挤。
     * 层信息挪到下一行（`_focusSub()`），一行只说一件事。
     *
     * @returns {string}
     */
    _focusLine() {
        if (this.data.centerFocus) return '切换运限层';
        return this.data.selectedName || '命宫';
    },

    /**
     * 焦点副信息行：**层 + 标注合成一行**。
     *
     * 例：`本命`、`本命 · 大限 32-41 岁`、`本命 · 示例盘　说话换成你的生辰`。
     *
     * ⚠️ 为什么是「本命 · 大限」而不是只写当前层：
     * 运限层叠在本命盘上，只写「大限 32-41 岁」用户不知道它压在哪一层；
     * 两个都用「·」分开，一眼看清「本命盘的大限 32-41 岁」。
     *
     * @returns {string}
     */
    _focusSub() {
        const parts = [this.data.layerKey === 'natal' ? '本命盘' : this.data.layerTitle || ''];
        if (this.data.layerKey !== 'natal' && this.data.layerRole && !this.data.centerFocus) {
            parts.push(`本层${this.data.layerRole}`);
        }
        if (this.data.noticeLabel) parts.push(this.data.noticeLabel);
        return parts.filter(Boolean).join(' · ');
    },

    /**
     * 焦点详情行。
     *
     * 本命层给「命主 / 身主 / 阴阳男女 · 五行局」（紫微里这几个是入口信息）；
     * 运限层给「本层命宫落位 + 本层四化」（这一层跟本命层不同的地方就在这两项）。
     *
     * @returns {string}
     */
    _focusDetail() {
        const center = this.data.center || {};
        if (this.data.layerKey === 'natal') {
            const parts = [];
            if (center.mingZhu) parts.push(`命主${center.mingZhu}`);
            if (center.shenZhu) parts.push(`身主${center.shenZhu}`);
            if (center.yinYangGender) parts.push(center.yinYangGender);
            if (center.wuxingJuName) parts.push(center.wuxingJuName);
            return summarize(parts.join('　'), 22);
        }
        return summarize([this.data.layerSub, this.data.layerExtra].filter(Boolean).join('　'), 24);
    },

    /* ================================================================ *
     * 会话流
     * ================================================================ */

    /**
     * 会话流视图同步 —— 盘面页中宫摘要 + 对话页会话流 + 顶部缩略带，一次 setData。
     *
     * @returns {void}
     */
    _syncChat() {
        const digest = digestOf(this._turns);
        /**
         * 中宫引导语要跟着「有没有自己的盘」变。
         *
         * ⚠️ 之前是一句写死的话「说出生辰，或直接问我」，
         * 但盘面页上**不能说话**（盘面页的单击是「问这宫」）——
         * 用户说了自己的生辰之后，这句话就变成了假指引：
         * 他在盘面页找不到开口说话的地方。
         * ⇒ 示例盘：说生辰（盘面页的单击就是开口）；
         *   自己的盘：先选一宫，单击就解读。
         */
        /**
         * 中宫那一行「主行动文案」。
         *
         * ⚠️ 改版前这里是**两行**：引导语（`滑动选宫　单击就解读这一宫`）
         * + 建议语（`试试问：X`）—— 同一件事说了两遍，评审判「偏乱、反复」就是这个。
         * 现在合并成一行：示例盘说「说出生辰，或直接问我」，
         * 自己的盘说「试试问：X」。
         */
        const suggestionText = (this.data.suggestions || [])[this.data.suggestionIndex] || '';
        const digestLead = this._isDemo
            ? '说出生辰，或直接问我'
            : (suggestionText ? `试试问：${suggestionText}` : '');
        /**
         * 对话页底条那一行里的「引文已降级」标注。
         *
         * ⚠️ 原来它挂在每轮正文前面的标注行里（`turn-tag`）——
         * 元信息混在阅读流中间。改版后标注行整行删掉，
         * 引文披露挪到底条，跟免责、命盘库张数并成一条小字。
         *
         * @type {Array<Object>}
         */
        const turns = this._turns || [];
        const latest = turns.length ? turns[turns.length - 1] : null;
        const citation = latest && latest.citation ? latest.citation : '';
        this.setData({
            chatTurns: viewTurns(this._turns),
            /**
             * ⚠️ 标注行（`turn-tag`）**整行不渲染**：
             * 一行里塞了「最新 / 推演 / 焦点 / 引文已降级」四件事，
             * 而「焦点与层」已经并进对话页的固定头，「引文已降级」并进固定底条。
             * 剩下的「最新 / 推演」由「最新一轮在最上面」这个顺序本身说明。
             */
            chatRows: viewRows(this._turns).filter((r) => r.cls.indexOf('turn-tag') !== 0),
            chatEmpty: this._turns.length === 0,
            profileCount: (loadProfiles() || []).length,
            digestQuestion: digest.question ? summarize(digest.question, 20) : '',
            digestAnswer: digest.answer,
            digestLead,
            focusLine: this._focusLine(),
            centerClass: this.data.centerFocus ? 'on' : '',
            centerFoot: [this.data.centerStatus, this._hintFor(this.data.screen)].filter(Boolean).join(' · '),
            focusSub: this._focusSub(),
            focusDetail: this._focusDetail(),
            stripCells: this._stripCells(),
            suggestionText,
            footCite: citation ? ` · ${citation}` : '',
            hintLine: this._hintFor(this.data.screen)
        });
    },

    /**
     * 对话页顶部的盘面缩略带：12 格横排，当前宫高亮。
     *
     * ⚠️ 为什么要有这条带子：对话页之前是「解读页」——
     * 整屏换成一段文字，用户读到一半完全不知道自己问的是哪一宫。
     * 这条带子把「我在看哪」常驻在屏幕上，是这一版最要紧的改动之一。
     *
     * @returns {Array<Object>}
     */
    _stripCells() {
        return (this.data.cells || []).map((c) => ({
            branch: c.branch,
            short: shortPalaceName(c.name),
            activeClass: c.branch === this.data.selectedBranch ? 'on' : ''
        }));
    },

    /**
     * 标记一轮对话完成（落地答案 / 落地失败）。
     *
     * @param {string} id
     * @param {{ answer?: string, citation?: string, failed?: boolean }} patch
     */
    _settleTurn(id, patch) {
        const i = indexOfTurn(this._turns, id);
        if (i < 0) return;
        const turn = this._turns[i];
        this._turns[i] = {
            ...turn,
            answer: typeof patch.answer === 'string' ? patch.answer : turn.answer,
            citation: typeof patch.citation === 'string' ? patch.citation : turn.citation,
            pending: false,
            failed: Boolean(patch.failed)
        };
        /**
         * 答案落地 → 滚回顶部。
         *
         * ⚠️ 为什么必须回顶：
         * 回答是最长的一屏（1400 字 ≈ 30 行），落地时正文会把下面的一切顶下去；
         * 如果用户此刻停在别的位置，他看到的是「内容被推走」的混乱画面，
         * 而不是刚到手的答案。最新一轮本来就在最上面，回顶正好落在它的开头。
         */
        this.setData({ chatScrollTop: 0 });
        this._syncChat();
    },

    /**
     * 追问焦点：宫位 + 时间层。
     *
     * 时间层焦点靠**问题里的话**决定（「今年怎么样」→ 流年），
     * 问题没说就跟随当前盘面停在哪一层 —— 用户正在看的就是他要问的。
     * 后端只认白名单里的时间层（liunian / daxian），其余一律不传。
     *
     * @param {string} question
     * @returns {Object} focus
     */
    _focusFor(question) {
        const cell = cellAt(this.data.cells, this.data.selectedBranch);
        const focus = {};
        if (cell) {
            const dimension = dimensionOfPalace(cell.name);
            if (dimension) focus.dimension = dimension;
            focus.palace = cell.name;
        }
        const timeFocus = focusFromQuestion(question, this.data.layerKey);
        if (timeFocus && timeFocus.time) {
            focus.time = timeFocus.time;
            if (timeFocus.time === 'liunian') focus.targetYear = new Date().getFullYear();
        }
        return focus;
    },

    /**
     * 焦点的人话版（界面上要让用户看见自己在问哪一块）。
     *
     * @param {string} question
     * @returns {string}
     */
    _focusLabel(question) {
        const parts = [];
        const cell = cellAt(this.data.cells, this.data.selectedBranch);
        if (cell) parts.push(cell.name);
        const focus = this._focusFor(question);
        if (focus.time) parts.push(TIME_LAYER_NAMES[focus.time] || '');
        return parts.length ? `焦点：${parts.join('　·　')}` : '';
    },

    /* ================================================================ *
     * 提问
     * ================================================================ */

    /**
     * 盘面页单击 —— **就当前这一宫发问**。
     *
     * ⚠️ 为什么是「替用户问」而不是「让用户先说话」：
     * 盘面页是用户看到的第一样东西，此刻他手上只有一张陌生的盘，
     * 还不知道该问什么。此时要求他开口 = 第一分钟就卡住。
     * 替用户问一句「这一宫怎么样」，他立刻看到一问一答的样子，
     * 也立刻明白「这东西会跟我说话」。
     *
     * 回答走**数据集原文检索**（项目硬规则：解读正文不许模型凭空生成）。
     *
     * @returns {Promise<void>}
     */
    async _askPalace() {
        if (!this.data.ready) return;
        const cell = cellAt(this.data.cells, this.data.selectedBranch);
        if (!cell) return;

        /**
         * 示例盘不能问解读 —— 那解读是**别人**的盘，问出来只会误导。
         *
         * ⚠️ 示例盘上单击 = **直接开口**（不是「问这一宫」）：
         * 用户此刻手里只有一张陌生人的盘，他需要的是「说出你的生辰」，
         * 不是「解读这张盘」。示例盘上问解读，等于拿别人的盘回答他，
         * 他还分不清这是不是自己的 —— 这是最不该出错的地方。
         */
        if (this.data.demoLabel) {
            await this._startVoiceQuestion();
            return;
        }

        const question = palaceQuestion(cell.name);
        const dimension = dimensionOfPalace(cell.name);
        /**
         * 解读原文来自**本命盘**的数据集（13 维按本命宫位收录，没有运限版本），
         * 所以必须把「这段话说的是哪一宫」讲清楚 —— 尤其在运限层里，
         * 同一个地支在本命和本层的宫名不是一回事。
         */
        const roleText =
            this.data.layerKey === 'natal' || !this.data.layerRole
                ? ''
                : `　·　本层为${this.data.layerRole}`;

        const turn = createTurn({
            question,
            kind: TURN_KIND.READING,
            focus: `本命${cell.name} · ${dimension ? DIMENSION_LABELS[dimension] : '命盘'}${roleText}`
        });
        /** 记下是哪一宫 —— 失败重试时回到这一宫，而不是用户后来滑到的那一宫 */
        turn.branch = cell.branch;
        this._turns = appendTurn(this._turns, turn, MAX_TURNS);
        this._goChat();
        /**
         * 先念**宫位摘要**（宫名 + 主星），再接解读正文（enqueue）。
         *
         * ⚠️ 为什么不是念问题句：
         * 问题是**我们替用户生成的**，用户没说过，念出来是「自问自答」；
         * 而宫名 + 主星是用户真正需要被告知的上下文 ——
         * 眼镜上他不一定盯着屏，得让他知道自己在问哪一宫。
         */
        speak(`${cell.name}，${speakableStars(cell.majorText)}`);

        const seq = ++this._readingSeq;
        try {
            const text = await this._readingFor(dimension, seq);
            if (seq !== this._readingSeq) return;
            this._settleTurn(turn.id, { answer: text, citation: this._citationLabel || '' });
            /** 接在宫位摘要后面播（enqueue），不打断摘要 */
            if (!this._hidden) speak(text, { replace: false });
        } catch (err) {
            if (seq !== this._readingSeq) return;
            this._settleTurn(turn.id, {
                answer: '这一段暂时没有取到，单击重试。',
                failed: true
            });
        }
    },

    /**
     * 对话页单击：
     *  · 最新一轮失败了 ⇒ **重试这一轮**（界面上写的就是「单击重试」）；
     *  · 宿主没有语音识别 ⇒ 问当前建议语；
     *  · 否则 ⇒ 开口问。
     */
    _chatConfirm() {
        const turns = this._turns || [];
        const latest = turns.length ? turns[turns.length - 1] : null;
        if (latest && latest.failed && !this._askLoading) {
            this._retryTurn(latest);
            return;
        }
        if (!canListen()) {
            this._askSuggestion();
            return;
        }
        this._startVoiceQuestion();
    },

    /**
     * 重试失败的一轮：把失败那一轮拿掉，用同样的问题重新问。
     *
     * @param {Object} turn
     */
    _retryTurn(turn) {
        this._turns = (this._turns || []).filter((t) => t.id !== turn.id);
        if (turn.kind === TURN_KIND.READING && typeof turn.branch === 'number') {
            this.setData({
                selectedBranch: turn.branch,
                centerFocus: false,
                cells: markActive(this.data.cells, turn.branch)
            });
            this._askPalace();
            return;
        }
        this._submitAsk(turn.question);
    },

    /**
     * 用建议语发问 —— 宿主没有语音识别能力时（模拟器）单击走这里。
     *
     * @returns {Promise<void>}
     */
    async _askSuggestion() {
        const list = this.data.suggestions || [];
        if (!list.length) return;
        const question = list[this.data.suggestionIndex] || list[0];
        /** 问完自动轮到下一条，用户连按就是连问 */
        this.setData({
            suggestionIndex: nextSuggestionIndex(list, this.data.suggestionIndex, 1)
        });
        await this._submitAsk(question);
    },

    /**
     * 命盘库 → 视图行。
     *
     * ⚠️ **只取前 20 张**（`MAX_PROFILES`），一张一行。
     *
     * @returns {Array<{ id: string, label: string, tag: string }>}
     */
    _profileRows() {
        const list = loadProfiles() || [];
        return list.map((p, i) => ({
            id: p.id,
            label: `${p.year}年${p.month}月${p.day}日 ${HOUR_LABELS[p.hour] || ''} ${
                p.gender === 'female' ? '女' : '男'
            }`,
            /** 第一张是最近用的那张（`upsertProfile` 把它放在最前） */
            tag: i === 0 ? '当前' : ''
        }));
    },

    /**
     * 打开 / 关闭命盘库面板（**有键盘的宿主**才有入口）。
     *
     * ⚠️ 眼镜上没有触摸 ⇒ 面板开不了 ⇒ 眼镜上的换盘走**语音说生辰**。
     *
     * @returns {void}
     */
    onOpenProfilePanel() {
        const open = !this.data.profilePanel;
        const rows = open ? this._profileRows() : [];
        this.setData({
            profilePanel: open,
            profileRows: rows,
            profileIndex: 0,
            profileCurrent: rows[0] || {
                id: '',
                label: '还没有你的盘 —— 说个生辰吧'
            }
        });
    },

    /** 面板里往上一张 */
    onProfilePrev() {
        const rows = this.data.profileRows || [];
        if (!rows.length) return;
        const index = (this.data.profileIndex - 1 + rows.length) % rows.length;
        this.setData({ profileIndex: index, profileCurrent: rows[index] });
    },

    /** 面板里往下一张 */
    onProfileNext() {
        const rows = this.data.profileRows || [];
        if (!rows.length) return;
        const index = (this.data.profileIndex + 1) % rows.length;
        this.setData({ profileIndex: index, profileCurrent: rows[index] });
    },

    /**
     * 切到面板里高亮的那张盘。
     *
     * ⚠️ 换盘必清会话流 —— `_chart()` 里已经清（解读缓存、引文标注、
     * 会话流、追问上下文都是上一张盘的，不清会读到旧人的解读）。
     *
     * @returns {Promise<void>}
     */
    async onProfilePick() {
        const current = this.data.profileCurrent || {};
        const list = loadProfiles() || [];
        const p = list.find((x) => x.id === current.id);
        if (!p) {
            this._refreshStatus('没有可切换的盘');
            return;
        }
        this.setData({ profilePanel: false, profileRows: [] });
        const birth = {
            year: p.year,
            month: p.month,
            day: p.day,
            hour: p.hour,
            gender: p.gender,
            name: p.name || '',
            hourEstimated: p.hourEstimated === true
        };
        speak('好，换盘');
        await this._chart(birth);
    },

    /**
     * 点一条建议语 → 直接发问（**有键盘的宿主上的鼠标路径**）。
     *
     * ⚠️ **眼镜上 `bindtap` 不会触发**（眼镜没有触摸）——
     * 眼镜上的同一件事走「单击开口问」；没有语音识别的宿主单击走建议语（`_askSuggestion`）。
     *
     * @param {number} index 建议语序号
     * @returns {Promise<void>}
     */
    async _askSuggestionAt(index) {
        const list = this.data.suggestions || [];
        const question = list[index];
        if (!question) return;
        /** 问完自动轮到下一条，用户连点就是连问 */
        this.setData({
            suggestionIndex: nextSuggestionIndex(list, this.data.suggestionIndex, 1)
        });
        await this._submitAsk(question);
    },

    onSug0() {
        return this._askSuggestionAt(0);
    },

    onSug1() {
        return this._askSuggestionAt(1);
    },

    onSug2() {
        return this._askSuggestionAt(2);
    },

    onSug3() {
        return this._askSuggestionAt(3);
    },

    /**
     * 打字提问（**只在有键盘的宿主上出现** —— 模拟器 / 电脑）。
     *
     * @param {Object} event ink 的 `bindinput` 事件
     * @returns {void}
     */
    onTypeInput(event) {
        const value = event && event.detail ? event.detail.value : '';
        this.setData({ typedText: typeof value === 'string' ? value : '' });
    },

    /**
     * 发送打字的问题 —— 与语音/建议语走**同一条** `_submitAsk` 通道。
     *
     * @returns {Promise<void>}
     */
    async onSendTyped() {
        const text = normalizeQuestion(this.data.typedText);
        if (!text) {
            this._refreshStatus('先输入一句问题');
            return;
        }
        this.setData({ typedText: '' });
        await this._submitAsk(text);
    },

    /**
     * 对话页单击 —— **开口提问**。
     *
     * ⚠️ 走**连续识别**（lib/voice-input.js 的 listenContinuous）：
     * 一次说完一整句，中间不停顿 —— 旧的一次性识别会把长句截断。
     *
     * @returns {Promise<void>}
     */
    async _startVoiceQuestion() {
        if (this._listening) {
            /** 识别中再按一次 —— 同样不能静默丢弃（缺陷 A） */
            this._refreshStatus('正在聆听，请稍候');
            return;
        }
        this._listening = true;
        const seq = ++this._voiceSeq;
        this.setData({ hintLine: this._hintFor(SCREEN.CHAT) });
        this._refreshStatus('在听……请说出你的问题');
        let text = '';
        try {
            /**
             * 看门狗：识别会话**必须**有终点。
             *
             * ⚠️ 为什么不能只靠 listenSession 自己的超时（2026-11-13 实测）：
             * 宿主有可能既不回调 `onend`、也不给结果，
             * 于是 `await` 永远挂着 ⇒ `_listening` 永远是 true
             * ⇒ **这之后的每一次开口都被 `if (this._listening) return;` 挡掉**
             * ⇒ 语音输入在真机上彻底死掉，而且用户没有任何办法恢复。
             * 眼镜上没有键盘，「重开应用」是唯一的出路 —— 不能接受。
             *
             * 所以这里再套一层**硬超时**：超了就算没听到，
             * 状态行回到「没听清，再说一次」，`_listening` 复位，下一次开口照常能用。
             */
            text = await withTimeout(
                listenContinuous({
                    onPartial: (partial) => {
                        /** 会话已经结束就别再改状态行（迟到的回调不许把界面说谎） */
                        if (seq !== this._voiceSeq || !this._listening) return;
                        this._refreshStatus(partial ? `在听：${summarize(partial, 18)}` : '在听……');
                    }
                }),
                VOICE_HARD_TIMEOUT
            );
        } catch (err) {
            /** 超时/异常都当「没听到」，不能把页面卡在「在听……」 */
            text = '';
        } finally {
            /** 只有还是这一轮的时候才复位，别把后来那一轮的锁给拆了 */
            if (seq === this._voiceSeq) this._listening = false;
        }
        if (seq !== this._voiceSeq) return;

        const question = normalizeQuestion(text);
        if (!question) {
            this.setData({ hintLine: this._hintFor(SCREEN.CHAT) });
            this._refreshStatus('没听清，再说一次');
            this._syncChat();
            return;
        }

        /**
         * 说的是不是**生辰**？
         *
         * 「换生辰」没有占手势（盘面页只有 4 个手势，要干的却是 5 件事：
         * 选宫 / 问这宫 / 切层 / 换生辰 / 退出），
         * 所以它走**语音** —— 对话页开口说话，识别到生辰就重排，说的是问题就追问。
         * 这也符合眼镜的形态：说话本来就是这里最自然的输入。
         *
         * ⚠️ 误判风险很低：parseBirthFromSpeech 要求**年 + 月 + 日 + 性别**齐全，
         * 「我今年怎么样」这种问句解析不出来（缺月/日），不会被误当成生辰。
         */
        const birth = parseBirthFromSpeech(text);
        if (birth) {
            speak('好，重新给你排盘');
            await this._chart(birth);
            return;
        }
        if (this._isDemo) {
            this._openInput();
            return;
        }

        /**
         * 说的是问题 —— 进对话页再问。
         *
         * ⚠️ 盘面页也能开口（示例盘上单击就是听），
         * 所以这里必须自己切屏，不能假设已经在对话页。
         */
        if (this.data.screen !== SCREEN.CHAT) this._goChat();
        await this._submitAsk(question);
    },

    /**
     * 发一轮自由追问（走模型）。
     *
     * @param {string} question
     * @returns {Promise<void>}
     */
    async _submitAsk(question) {
        const q = normalizeQuestion(question);
        if (!q || !this.data.ready || this._isDemo) return;
        if (this._askLoading) {
            /**
             * 推演期间再按一次 —— **不能静默丢弃**（2026-11-14 缺陷 A）。
             *
             * ⚠️ 静默 `return` 的观感就是「按了没反应 = 程序死了」，
             * 而真机录视频时评委看到的也是这个。必须给一句人话。
             */
            this._refreshStatus('正在推演，请稍候');
            return;
        }

        /**
         * 代际令牌：回答最长要等 120s（lib/api.js TIMEOUTS.ask），
         * 等待期间用户可能已取消 —— 迟到的答案不得落地
         * （更不能 speak 给一个已经取消的会话）。
         */
        const seq = ++this._askSeq;
        /** 带上最近几轮问答作上下文，追问才接得上话 */
        const turns = this._askTurns.slice();

        const turn = createTurn({
            question: q,
            kind: TURN_KIND.ASK,
            focus: this._focusLabel(q)
        });
        this._turns = appendTurn(this._turns, turn, MAX_TURNS);
        this._askLoading = true;
        this.setData({ hintLine: this._hintFor(SCREEN.CHAT), chatScrollTop: 0 });
        this._refreshStatus('正在推演……');
        this._syncChat();

        try {
            const res = await requestAsk(this._birth, q, turns, this._focusFor(q));
            if (seq !== this._askSeq) return;
            this._askLoading = false;
            const answer = (res && res.answer) || '这一问暂时没有回答。';
            this._settleTurn(turn.id, {
                answer,
                citation: (res && res.citationModeLabel) || ''
            });
            this._askTurns.push({ question: q, answer });
            if (this._askTurns.length > 3) this._askTurns.shift();
            this._refreshStatus('');
            if (!this._hidden) speak(answer);
        } catch (err) {
            if (seq !== this._askSeq) return;
            this._askLoading = false;
            /**
             * 把失败原因打出来 —— 真机上没有开发者工具，
             * 页面自带的 `[ziwei-agent] …` 日志是**唯一的诊断入口**。
             * DEVICE-CHECKLIST §1.5 T2 就是靠它确认设备到底报了什么。
             */
            console.info(
                '[ziwei-agent] 追问失败：',
                err && err.message ? err.message : String(err)
            );
            this._settleTurn(turn.id, {
                answer: '这一问暂时没有回答，单击重试。',
                failed: true
            });
            this._refreshStatus('');
        }
    },

    /**
     * 取某宫的解读原文（**数据集原文检索**，不是模型生成）。
     *
     * @param {string|null} dimension
     * @param {number} seq
     * @returns {Promise<string>}
     */
    async _readingFor(dimension, seq) {
        if (!this._readingCache) {
            const res = await requestReading(this._birth);
            if (seq !== this._readingSeq) return '';
            if (res && res.status === 'not-covered') {
                return res.message || '数据集尚未收录这张盘。';
            }
            if (!res || res.status !== 'ok' || !Array.isArray(res.dimensions)) {
                throw new Error('invalid reading response');
            }
            this._readingCache = res.dimensions;
            this._citationLabel = res.citationModeLabel || '';
        }
        const hit = this._readingCache.find((d) => d.key === dimension);
        if (hit && hit.text) return hit.text;

        // 该宫没有对应维度时，退到总览
        const fallback = this._readingCache.find((d) => d.key === 'overview');
        return fallback ? fallback.text : '这一段解读暂时没有收录。';
    },

    /* ================================================================ *
     * 屏切换
     * ================================================================ */

    /**
     * 去对话页。
     *
     * @returns {void}
     */
    _goChat() {
        stopSpeaking();
        this.setData({
            screen: SCREEN.CHAT,
            chatScrollTop: 0,
            hintLine: this._hintFor(SCREEN.CHAT)
        });
        this._syncChat();
    },

    /**
     * 回盘面页。
     *
     * @returns {void}
     */
    _goBoard() {
        this._voiceSeq += 1;
        this._listening = false;
        cancelListen();
        this._askSeq += 1;
        this._readingSeq += 1;
        this._askLoading = false;
        this._turns = this._turns.filter((turn) => !turn.pending);
        stopSpeaking();
        this.setData({
            screen: SCREEN.BOARD,
            hintLine: this._hintFor(SCREEN.BOARD)
        });
        this._refreshStatus();
        this._syncChat();
    },

    /* ================================================================ *
     * 滚动
     * ================================================================ */

    /**
     * 会话流翻页。
     *
     * @param {number} delta -1 往上 / +1 往下
     */
    _scrollChat(delta) {
        /**
         * 上限按内容高度估出来 —— 以前没有上限，往下滑过头之后
         * scrollTop 记成了一个比内容还大的数，再往回滑要白滑好几次才动。
         */
        const max = Math.max(0, estimateRowsHeight(this.data.chatRows) - CHAT_VIEWPORT_PX);
        const next = Math.min(max, Math.max(0, this.data.chatScrollTop + delta * SCROLL_STEP_PX));
        if (next !== this.data.chatScrollTop) this.setData({ chatScrollTop: next });
    },

    _stopHeadInput() {
        clearTimeout(this._firstFrameTimer);
        const sensor = this._headSensor;
        // stop 也可能触发 error。先撤销所有权，旧回调不能重启采样。
        this._headSensor = null;
        if (sensor) {
            try { sensor.stop(); } catch (err) { /* 宿主可能已经停采 */ }
        }
    },

    _startHeadInput(tilt = false) {
        if (!this._viewReady || this._hidden || this._headSensor) return;
        let sensor;
        const fallback = () => {
            if (sensor && this._headSensor !== sensor) return;
            this._stopHeadInput();
            if (!tilt) this._startHeadInput(true);
        };
        try {
            sensor = tilt ? new Accelerometer({ frequency: 30 }) : new AbsoluteOrientationSensor({ frequency: 30 });
            this._headSensor = sensor;
            // 首次瞄准可以落在任一宫，即使先由镜腿选过同一个宫。
            let state = tilt ? createTiltState() : createCursorState({ branch: -1 });
            sensor.addEventListener('error', fallback);
            sensor.addEventListener('reading', () => {
                if (this._headSensor !== sensor) return;
                const result = tilt
                    ? updateTilt(state, sensor)
                    : updateCursor(state, Array.from(sensor.quaternion || []));
                state = result.state;
                if (tilt ? state.rest : state.baseline) clearTimeout(this._firstFrameTimer);
                if (!result.changed || !this.data.ready || this.data.screen !== SCREEN.BOARD) return;
                if (tilt) this._stepPalace(result.direction);
                else this._select(result.branch);
            });
            this._firstFrameTimer = setTimeout(fallback, 1500);
            sensor.start();
        } catch (err) {
            fallback();
        }
    },

    /**
     * 沿盘面外圈走一宫。
     *
     * 十二宫按「巳午未申酉戌亥子丑寅卯辰」排布（见 `lib/chart-layout.js`），
     * `stepRing(branch, ±1)` 就是相邻宫；运限层可用时，辰 ↔ 巳 之间多一站中宫。
     *
     * @param {number} delta -1 上一宫 / +1 下一宫
     */
    _stepPalace(delta) {
        const first = RING_ORDER[0];
        const last = RING_ORDER[RING_ORDER.length - 1];
        const current = this.data.selectedBranch;
        if (this.data.centerFocus) {
            this._select(delta > 0 ? first : last, true);
            return;
        }
        /** 运限层可用时，焦点环在「辰 ↔ 巳」之间多一站：中宫（切运限层） */
        const wraps = (delta > 0 && current === last) || (delta < 0 && current === first);
        if (wraps && this._layersReady) {
            this._focusCenter();
            return;
        }
        this._select(stepRing(current, delta));
    },

    /**
     * 焦点移到中宫 —— 单击就切换运限层。
     */
    _focusCenter() {
        this.setData({
            centerFocus: true,
            cells: markActive(this.data.cells, -1)
        });
        speak('中宫，单击切换运限');
        this._syncChat();
    },

    /**
     * @param {number} branch
     * @param {boolean} [force] 焦点从中宫回来时，即使是同一宫也要重画
     */
    _select(branch, force) {
        if (branch === this.data.selectedBranch && !force && !this.data.centerFocus) return;
        const cells = markActive(this.data.cells, branch);
        const cell = cellAt(cells, branch);
        this.setData({
            cells,
            centerFocus: false,
            selectedBranch: branch,
            selectedName: cell ? cell.name : '',
            layerRole: this.data.layerKey !== 'natal' && cell ? (cell.fortuneShort || '') : ''
        });
        /**
         * 滑动 / 转头选宫要有声音反馈：眼镜上用户不一定盯着屏，
         * 不报宫名就是「盲滑」。tts 模块头注释就要求每步操作出声，
         * 之前这里是哑的。
         */
        if (cell) speak(cell.name);
        this._syncChat();
    },

    /* ================================================================ *
     * 语音录入生辰
     * ================================================================ */

    /**
     * 打开生辰录入页（排盘失败时的重录入口；平时换生辰走对话页开口说）。
     */
    _openInput() {
        /** 新一次录入，作废旧识别的迟到结果，停掉可能还在念的播报 */
        this._voiceSeq += 1;
        /**
         * ⚠️ 必须同时解掉「正在听」那把锁：
         * `_voiceSeq` 作废了旧会话，但 `_listening` 还是 true 的话，
         * 这一页上再开口说话会被 `if (this._listening) return;` 直接挡掉 ——
         * 用户在这个页面上唯一能做的事就是说话，挡掉就等于页面死了。
         */
        this._listening = false;
        cancelListen();
        stopSpeaking();
        this.setData({
            screen: SCREEN.INPUT,
            needInput: true,
            heardText: '',
            errorText: '',
            voiceHint: '说出你的生辰：哪年哪月哪日、大概几点、男或女',
            inputHint: this._chartJson
                ? '单击开始识别　返回键回盘面'
                : '单击开始识别　返回键退出',
            hintLine: this._hintFor(SCREEN.INPUT)
        });
    },

    /**
     * 生辰录入页的返回键。
     *
     * 分两种情况：
     *   · **已经有盘**（`_chartJson` 有值）→ 回到盘面，这是「取消这次重录」；
     *   · **还没有盘**（首次启动必须录入，语音解析失败）→ 才退出应用。
     *
     * 判据用 `_chartJson` 而不是 `data.ready`：`ready` 在排盘失败的分支里
     * 也会被置成 true，拿它当「有没有盘」的判据会把用户留在一个空屏上。
     */
    _closeInput() {
        /**
         * 作废正在进行的语音识别 —— 否则用户按返回键取消了，
         * listenOnce 的迟到 resolve 仍会把这次生辰排成盘。
         * cancelListen 尽力把设备上的识别也停掉（麦克风别对着空气收音）。
         */
        this._voiceSeq += 1;
        this._listening = false;
        cancelListen();
        if (this._chartJson) {
            this.setData({
                screen: SCREEN.BOARD,
                needInput: false,
                heardText: '',
                errorText: '',
                voiceHint: '说出你的生辰：哪年哪月哪日、大概几点、男或女',
                hintLine: this._hintFor(SCREEN.BOARD)
            });
            this._syncChat();
            return true;
        }
        /** 还没有盘：返回 = 退出智能体，交给宿主默认行为 */
        return false;
    },

    async _startVoiceInput() {
        /** 防重入：识别中再按单击不重复触发 */
        if (this._listening) {
            /** 但不能静默丢弃 —— 告诉用户「我在听」（缺陷 A） */
            this._refreshStatus('正在聆听，请稍候');
            return;
        }
        this._listening = true;
        /**
         * 代际令牌：识别等待期间用户可能按返回键取消（_closeInput）
         * 或重新打开录入 —— 迟到的识别结果不得再触发排盘。
         */
        const seq = this._voiceSeq;
        this.setData({ voiceHint: '在听……请说出你的生辰', heardText: '' });
        /**
         * ⚠️ 连续识别：生辰是「1990年1月1日早上男」这种**多个信息位**的话，
         * 一次性识别会把后半句截断（社区实战踩过的坑）。
         */
        let text = '';
        try {
            /** 同样的看门狗：识别必须有终点，否则这一页上的说话功能会死掉 */
            text = await withTimeout(
                listenOnce({
                    onPartial: (partial) => {
                        if (seq !== this._voiceSeq || !this._listening) return;
                        this.setData({ voiceHint: '在听……', heardText: partial });
                    }
                }),
                VOICE_HARD_TIMEOUT
            );
        } catch (err) {
            text = '';
        } finally {
            if (seq === this._voiceSeq) this._listening = false;
        }
        if (seq !== this._voiceSeq) return;
        if (!text) {
            this.setData({ voiceHint: '没听清，再说一次：1990年1月1日 早上 男' });
            return;
        }

        this.setData({ heardText: text });

        const birth = parseBirthFromSpeech(text);
        if (!birth) {
            this.setData({ voiceHint: '没听清出生日期，再说一次：1990年1月1日 早上 男' });
            return;
        }

        /**
         * 语音反馈。
         *
         * 眼镜上没有屏幕回看，识别结果**必须念出来**才算确认 ——
         * 用户需要知道自己听成了什么，尤其是时辰被估算的时候。
         */
        if (birth.hourEstimated) {
            this.setData({ voiceHint: '已识别，时辰按午时估算，正在排盘' });
            speak('已识别，时辰未指定，按午时估算，正在排盘');
        } else {
            this.setData({ voiceHint: '已识别，正在排盘' });
            speak('已识别，正在排盘');
        }
        this._chart(birth);
    }
};
</script>

<page>
    <view class="board" ink:if="{{screen === 'board'}}">
        <view ink:for="{{cells}}" ink:key="branch" class="cell p{{item.branch}} {{item.activeClass}}">
            <view class="cell-head">
                <view class="head-left">
                    <text class="palace-name">{{item.name}}</text>
                    <text class="fortune-name" ink:if="{{item.fortuneShort}}">{{item.fortuneShort}}</text>
                </view>
                <text class="gan-zhi">{{item.stemName}}{{item.branchName}}</text>
            </view>
            <text class="major">{{item.majorText}}</text>
            <text class="minor">{{item.minorText}}</text>
        </view>

        <view class="center {{centerClass}}">
            <text class="focus-name">{{focusLine}}</text>
            <text class="focus-sub">{{focusSub}}</text>
            <view class="center-divider"></view>
            <text class="center-suggest">{{digestLead}}</text>
            <text class="center-status">{{centerFoot}}</text>
        </view>
    </view>

    <view class="chat" ink:if="{{screen === 'chat'}}">
        <view class="chat-head">
            <text class="chat-head-text">{{layerTitle}} · {{selectedName}}</text>
        </view>

        <scroll-view class="chat-scroll" scroll-y="{{true}}" scroll-top="{{chatScrollTop}}">
            <view class="row" ink:for="{{chatRows}}" ink:key="id">
                <text class="{{item.cls}}">{{item.text}}</text>
            </view>

            <view class="chat-empty" ink:if="{{chatEmpty}}">
                <text class="chat-empty-title">{{chatEmptyTitle}}</text>
                <text class="chat-empty-sub">单击镜腿开口问　双击回盘面</text>
                <text class="chat-empty-format">说生辰：1990年1月1日 早上 男</text>
                <view class="chat-sug" ink:for="{{suggestions}}" ink:key="*this">
                    <text class="chat-sug-item">{{item}}</text>
                </view>
            </view>
        </scroll-view>

        <view class="chat-ask" ink:if="{{canType}}">
            <view class="chat-ask-row">
                <view class="chat-chip" bindtap="onSug0">{{sug0}}</view>
                <view class="chat-chip" bindtap="onSug1">{{sug1}}</view>
            </view>
            <view class="chat-ask-row">
                <view class="chat-chip" bindtap="onSug2">{{sug2}}</view>
                <view class="chat-chip" bindtap="onSug3">{{sug3}}</view>
            </view>
            <view class="chat-ask-row">
                <input class="chat-input" value="{{typedText}}" bindinput="onTypeInput" placeholder="或在这里打字提问" />
                <view class="chat-send" bindtap="onSendTyped">发送</view>
            </view>
        </view>

        <view class="chat-panel" ink:if="{{profilePanel}}">
            <text class="chat-panel-title">命盘库 · 共 {{profileCount}} 张</text>
            <text class="chat-panel-cur">{{profileCurrent.label}}</text>
            <view class="chat-panel-btns">
                <view class="chat-panel-btn" bindtap="onProfilePrev">上一张</view>
                <view class="chat-panel-btn" bindtap="onProfileNext">下一张</view>
                <view class="chat-panel-btn" bindtap="onProfilePick">切到这张</view>
            </view>
        </view>

        <view class="chat-foot">
            <view class="foot-row">
                <text class="foot-suggest">{{hintLine}}</text>
                <text class="foot-status" ink:if="{{footStatus}}">{{footStatus}}</text>
            </view>
            <view class="foot-note">
                <text class="foot-note-text">仅供传统文化学习与研究之用 · 不构成医疗、法律、投资或人生决策建议{{footCite}}</text>
                <view class="foot-lib" bindtap="onOpenProfilePanel" ink:if="{{canType}}">
                    <text class="foot-lib-text">命盘库 {{profileCount}} 张 · 点这里换一张盘</text>
                </view>
                <view class="foot-lib" ink:if="{{!canType}}">
                    <text class="foot-lib-text">命盘库 {{profileCount}} 张 · 说生辰换盘</text>
                </view>
            </view>
        </view>
    </view>

    <view class="overlay" ink:if="{{screen === 'input'}}">
        <text class="overlay-title">说出你的生辰</text>
        <text class="overlay-body">{{voiceHint}}</text>
        <text class="overlay-body strong" ink:if="{{heardText}}">{{heardText}}</text>
        <text class="overlay-body dim">格式：1990年1月1日 早上 男　不知道时辰就说「不知道时辰」</text>
        <text class="overlay-body error" ink:if="{{errorText}}">{{errorText}}</text>
        <text class="overlay-hint">{{inputHint}}</text>
    </view>
</page>

<style>
page {
    width: 480px;
    height: 352px;
    background-color: #000000;
}

/*
 * ================= 单色绿屏的视觉规范（2026-11-15 UI 改版） =================
 *
 * 颜色与字体挂在**根 view 的 class** 上，不挂 `page {}`。
 *
 * 原因：AIUI 的 WXSS 元素选择器文档只列了 view / text / image 等**组件**类型，
 * 没有列 `page`；官方三个样例（gyroscope-test / cut-card / tts）也**没有一个**
 * 用 `page {}`，全部把 background / color / font-family 写在根 view 的 class 上。
 *
 * 代价很致命：单色绿屏是黑底，若 color 继承不上，
 * 所有没显式写 color 的文字（宫名、中宫标题、正文）会变成**黑字黑底 = 整屏隐形**。
 * 颜色必须自己有落点，不能指望继承。
 *
 * ⚠️ **只有一个色相**（绿），层次只能靠三样东西拉开：
 *   · 字重（500 / normal 两档；官方单色绿规范不用 700 做层级）
 *   · 透明度（100% / 62% / 38% 三档）
 *   · 字号（22 / 16 / 15 / 12；官方规范：次要文字不小于 12px）
 * 焦点 = 2px 实线框 + 12% 绿底（官方：Strong focus 2px，Selected surface tint 12%）。
 * 三档亮度用的是同一支绿的三个既有色值，**不新增任何颜色**：
 *   100% = #40FF5E（主色）／62% = #269938（次要）／38% = #2f7a46（小字）／22% = #174526（细线）
 */
.board {
    position: relative;
    width: 480px;
    height: 352px;
    overflow: hidden;
    background-color: #000000;
    color: #40FF5E;
}

/* ------------------------------------------------------------------ *
 * 十二宫格：每格三行（宫名 / 主星 / 辅星+四化）
 * ------------------------------------------------------------------ */
.cell {
    position: absolute;
    width: 120px;
    height: 88px;
    box-sizing: border-box;
    padding: 3px 4px;
    overflow: hidden;
    border-right: 1px solid #174526;
    border-bottom: 1px solid #174526;
}

.cell-head {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    height: 17px;
}

/* 本命宫名 + 运限宫名小标并排 */
.head-left {
    display: flex;
    flex-direction: row;
    align-items: center;
}

.palace-name {
    font-size: 15px;
    line-height: 17px;
    font-weight: 500;
}

/*
 * 运限宫名小标（只在运限层出现，且与本命宫名相同时不显示）。
 *
 * 10px + 38% 亮度：它是**补充信息**，不能抢本命宫名的视觉权重，
 * 也不能让 120px 宽的格子溢出。
 */
.fortune-name {
    font-size: 12px;
    line-height: 17px;
    color: #2f7a46;
    margin-left: 2px;
}

/* 干支：右上角，10px + 38% */
.gan-zhi {
    font-size: 12px;
    line-height: 17px;
    color: #2f7a46;
}

/*
 * 主星：全站最大的一档（22px 粗体），最多占两行。
 *
 * ⚠️ `word-break: keep-all` 是**必须**的：
 * 主星串里带四化标记（例：`紫微 贪狼(权)`），22px 下这一串放不下一行，
 * 普通断行会把「贪狼」和它的「(权)」拆到两行 ——
 * 四化标记一旦跟星名分家，就变成**看不出是哪个星**的废字。
 * keep-all 只在词间断行 ⇒ 标记永远跟着它的星。
 */
.major {
    display: block;
    font-size: 22px;
    line-height: 24px;
    font-weight: 500;
    color: #40FF5E;
    word-break: keep-all;
    max-height: 48px;
    overflow: hidden;
}

/* 辅星：12px + 62%，只留一行 */
.minor {
    display: block;
    font-size: 12px;
    line-height: 14px;
    color: #269938;
    max-height: 14px;
    overflow: hidden;
}

/*
 * 选中宫：1px 实线描边（100% 亮度）。
 *
 * ⚠️ 单色绿屏没有第二种颜色可用，选中态只能靠**描边**说事 ——
 * 不加底色、不加阴影（圆角和阴影在绿屏上只会变成噪点）。
 */
.cell.on {
    border: 2px solid #40FF5E;
    background-color: #081f0b;
}

.center.on {
    border: 2px solid #40FF5E;
    background-color: #081f0b;
}


/* 十二宫网格：4×4 四四方阵，中宫留空（与 Web 端 GRID_POS 完全一致） */
.p0 { left: 240px; top: 264px; }
.p1 { left: 120px; top: 264px; }
.p2 { left: 0px; top: 264px; }
.p3 { left: 0px; top: 176px; }
.p4 { left: 0px; top: 88px; }
.p5 { left: 0px; top: 0px; }
.p6 { left: 120px; top: 0px; }
.p7 { left: 240px; top: 0px; }
.p8 { left: 360px; top: 0px; }
.p9 { left: 360px; top: 88px; }
.p10 { left: 360px; top: 176px; }
.p11 { left: 360px; top: 264px; }

/*
 * ================= 中宫 =================
 *
 * ⚠️ 位置与尺寸**不动**（240×176，正好落在四四方阵中间那个洞上）。
 *
 * 结构只有四行 + 一条细线（改版前是八行）：
 *   ① 焦点宫名（15 粗） ② 层与标注合成一行（12 / 62%）
 *   ─── 1px 细线
 *   ③ 主行动文案（12 / 62%） ④ 状态 + 手势提示合成一行（10 / 38%）
 */
.center {
    position: absolute;
    left: 120px;
    top: 88px;
    width: 240px;
    height: 176px;
    box-sizing: border-box;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    justify-content: center;
}

/* ① 焦点宫名 */
.focus-name {
    display: block;
    font-size: 15px;
    line-height: 20px;
    font-weight: 500;
}

/* ② 层与标注合成一行 */
.focus-sub {
    display: block;
    font-size: 12px;
    line-height: 17px;
    color: #269938;
}

/* 唯一的分隔细线：1px + 22% */
.center-divider {
    height: 1px;
    background-color: #174526;
    margin: 4px 0;
}

/* ③ 主行动文案（示例盘时是「说出生辰，或直接问我」） */
.center-suggest {
    display: block;
    font-size: 12px;
    line-height: 17px;
    color: #269938;
}

/*
 * ④ 状态 + 手势提示合成一行（10px + 38%）。
 *
 * 例：`端侧计算 · 滑动选宫　单击解读　双击退出`。
 * 手势提示与状态行合并 ⇒ 中宫只占一行，不再是三行提示。
 */
.center-status {
    display: block;
    font-size: 12px;
    line-height: 16px;
    color: #2f7a46;
}

/*
 * ================= 对话页 =================
 *
 * 结构：固定头（一行） + 正文（可滚） + 固定底条（两行）。
 * 顶部的十二宫缩写带、免责独立行、标注行**全部删掉** ——
 * 它们要么是盘面页的重复，要么是跟正文抢行的元信息。
 */
.chat {
    position: absolute;
    left: 0;
    top: 0;
    width: 480px;
    height: 352px;
    box-sizing: border-box;
    background-color: #000000;
    color: #40FF5E;
    display: flex;
    flex-direction: column;
}

/* 固定头：只有一行「层 · 焦点宫」 */
.chat-head {
    flex: none;
    padding: 4px 12px 4px 12px;
    box-sizing: border-box;
    border-bottom: 1px solid #174526;
}

.chat-head-text {
    font-size: 12px;
    line-height: 17px;
    color: #269938;
}

/*
 * 正文区：`flex: 1` 撑满剩余高度。
 *
 * ⚠️ `min-height: 0` 是**必须**的：flex 子项默认 `min-height: auto`
 * ⇒ 正文再长也不会缩，把固定底条顶出 352px 的屏外（底条是合规声明，
 * 必须一直看得见）。置 0 之后正文超出部分由 scroll-view 自己滚。
 */
.chat-scroll {
    flex: 1;
    min-height: 0;
    padding: 12px;
}

/*
 * 一行 = 一个 <view>，里面一个 <text>。
 *
 * ⚠️ 为什么每行都要包一层 view：
 * ink 里 `<text>` 默认是**行内**元素，直接并排会串成一行。
 * 一行一个 view（纵向 flex）才真正一行一行往下排。
 */
.row {
    display: flex;
    flex-direction: column;
}

/*
 * 用户问的那一句：22px 粗体 + 左侧 1px 竖线缩进。
 *
 * 竖线是**全页唯一的一条竖线**，用来把「用户说的」和「答的」分开。
 */
.turn-q {
    display: block;
    font-size: 16px;
    line-height: 24px;
    font-weight: 500;
    color: #40FF5E;
    border-left: 1px solid #40FF5E;
    padding-left: 12px;
    margin-bottom: 8px;
}

/* 小标题（`【命格总览】` 这种）：15px 粗体 */
.turn-h {
    display: block;
    font-size: 15px;
    line-height: 22px;
    font-weight: 500;
    color: #40FF5E;
    margin-top: 12px;
    margin-bottom: 4px;
}

/* 正文段：22px 常规，行高 1.55，段间 12px */
.turn-p {
    display: block;
    font-size: 16px;
    line-height: 24px;
    color: #40FF5E;
    margin-bottom: 12px;
}

/* 列表项（推导条目）：缩进 12px */
.turn-li {
    display: block;
    font-size: 16px;
    line-height: 24px;
    color: #40FF5E;
    padding-left: 12px;
    margin-bottom: 4px;
}

/* 等待中：62% 亮度 */
.turn-p.loading {
    color: #269938;
}

/* 失败：单色屏没有红色，靠**字重**说事 */
.turn-p.failed {
    color: #40FF5E;
    font-weight: 500;
}

.chat-empty {
    margin-top: 4px;
}

.chat-empty-title {
    display: block;
    font-size: 22px;
    line-height: 30px;
    font-weight: 500;
}

.chat-empty-sub {
    display: block;
    font-size: 12px;
    line-height: 18px;
    color: #269938;
    margin-top: 8px;
}

.chat-empty-format {
    display: block;
    font-size: 12px;
    line-height: 18px;
    color: #269938;
    margin-top: 4px;
}

.chat-sug {
    display: flex;
    flex-direction: column;
    margin-top: 8px;
}

.chat-sug-item {
    display: block;
    font-size: 15px;
    line-height: 22px;
    color: #269938;
}

/*
 * 「怎么问」入口区（只在**有键盘的宿主**上出现：模拟器 / 电脑）。
 *
 * 眼镜上没有键盘 ⇒ 这里只有固定底条那一行手势提示。
 *
 * 布局：`.chat-scroll` 是 `flex: 1` ⇒ 这一区自动占高度、正文区自动让位，
 * 不用手算像素（记忆教训：写了宽度不等于渲染出来是那个宽度）。
 */
.chat-ask {
    flex: none;
    padding: 8px 12px 4px 12px;
}

.chat-ask-row {
    display: flex;
    flex-direction: row;
    margin-bottom: 4px;
}

/* 建议语 chip：纯问题文本，方形描边、无圆角 */
.chat-chip {
    flex: 1;
    margin-right: 6px;
    padding: 4px;
    border: 1px solid #40FF5E;
    font-size: 12px;
    line-height: 16px;
    color: #40FF5E;
}

.chat-input {
    flex: 1;
    height: 24px;
    padding: 0 4px;
    font-size: 12px;
    line-height: 16px;
    color: #40FF5E;
    background-color: #000000;
    border: 1px solid #40FF5E;
}

.chat-send {
    margin-left: 6px;
    padding: 4px 8px;
    border: 1px solid #40FF5E;
    font-size: 12px;
    line-height: 16px;
    color: #40FF5E;
}

.chat-panel {
    flex: none;
    padding: 8px 12px;
    border-top: 1px solid #174526;
}

.chat-panel-title {
    display: block;
    font-size: 15px;
    line-height: 20px;
    font-weight: 500;
}

.chat-panel-cur {
    display: block;
    font-size: 12px;
    line-height: 18px;
    color: #269938;
    margin-top: 4px;
}

.chat-panel-btns {
    display: flex;
    flex-direction: row;
    margin-top: 8px;
}

.chat-panel-btn {
    flex: 1;
    margin-right: 6px;
    padding: 4px;
    border: 1px solid #40FF5E;
    font-size: 12px;
    line-height: 16px;
    color: #40FF5E;
}

/*
 * ================= 固定底条 =================
 *
 * 两行：
 *   第 1 行  左：当前屏手势提示（12 / 100%）  右：状态「端侧计算」（12 / 38%）
 *   第 2 行  10 / 38%：免责 + 引文标注 + 命盘库张数，**并成一条小字**
 *
 * ⚠️ 免责声明（合规要求：眼镜上能看到）放在**滚动区之外**：
 * 会话流会滚，声明必须一直看得见。
 */
.chat-foot {
    flex: none;
    padding: 6px 12px 6px 12px;
    box-sizing: border-box;
    border-top: 1px solid #174526;
}

.foot-row {
    display: flex;
    flex-direction: row;
    align-items: flex-start;
    justify-content: space-between;
}

.foot-suggest {
    font-size: 12px;
    line-height: 17px;
    color: #40FF5E;
}

.foot-status {
    margin-left: 8px;
    font-size: 12px;
    line-height: 16px;
    color: #2f7a46;
}

.foot-note {
    display: flex;
    flex-direction: row;
    align-items: flex-start;
    margin-top: 4px;
}

.foot-note-text {
    flex: 1;
    font-size: 12px;
    line-height: 16px;
    color: #2f7a46;
}

.foot-lib {
    flex: none;
    margin-left: 8px;
}

.foot-lib-text {
    font-size: 12px;
    line-height: 16px;
    color: #2f7a46;
}

/* ================= 生辰录入页 ================= */
.overlay {
    position: absolute;
    left: 0;
    top: 0;
    width: 480px;
    height: 352px;
    box-sizing: border-box;
    padding: 16px;
    background-color: #000000;
    color: #40FF5E;
    display: flex;
    flex-direction: column;
}

.overlay-title {
    font-size: 22px;
    line-height: 30px;
    font-weight: 500;
    margin-bottom: 12px;
}

.overlay-body {
    font-size: 15px;
    line-height: 22px;
    margin-bottom: 8px;
}

.overlay-body.strong {
    font-size: 15px;
    line-height: 22px;
    font-weight: 500;
}

/* 格式提示：12px + 38% */
.overlay-body.dim {
    font-size: 12px;
    line-height: 18px;
    color: #2f7a46;
}

/* 错误文案：单色屏没有红色，用**字重**区分 */
.overlay-body.error {
    font-size: 15px;
    line-height: 22px;
    font-weight: 500;
    color: #40FF5E;
}

.overlay-hint {
    position: absolute;
    left: 16px;
    bottom: 12px;
    font-size: 12px;
    line-height: 16px;
    color: #2f7a46;
}
</style>
