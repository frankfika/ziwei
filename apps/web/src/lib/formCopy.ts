/**
 * 排盘表单域的界面文案（中文 / English）—— 表单、时辰、星册、日期下拉、校验提示。
 *
 * 只管界面骨架：控件标签、按钮、提示、错误、占位符。
 * 命盘数据原文（解读正文、维度名、星曜名）不走这里。
 * 时辰 / 星曜是领域专名：中文原词保留，英文只加释义（子时 · Zi hour）。
 */

import type { Lang } from './quotaCopy';
import type { ChartTopic } from './chartTopic';
import type { BirthErrorCode, Gender } from './birth';
import { GENDER_LABEL, GENDER_LABEL_EN } from './birth';

/** 英文月份缩写（日期下拉用） */
const MONTH_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const p2 = (n: number): string => String(n).padStart(2, '0');

export interface FormCopy {
  // ── 提交 ──────────────────────────────────────────────
  submit: string;
  submitting: string;
  topicTitle: Record<ChartTopic, string>;
  askDate: string;
  askTime: string;
  askMidnight: string;
  ready: string;
  dateReply: (month: number, day: number) => string;
  timeReply: (hour: number) => string;
  askName: string;
  greet: (name: string) => string;
  robot: string;
  master: string;
  steps: [string, string, string];
  next: [string, string];
  previous: string;
  quick: string;
  guided: string;
  guest: string;
  edit: (field: string) => string;
  timeRequired: string;
  // ── 字段 ──────────────────────────────────────────────
  nameLabel: string;
  namePlaceholder: string;
  dateLabel: string;
  yearNotCovered: string;
  partTime: string;
  // ── 时辰 ──────────────────────────────────────────────
  timeLabel: string;
  modeShichen: string;
  modeClock: string;
  shichenAria: string;
  clockAria: string;
  /** 时辰下拉的占位项（未选时） */
  shichenPlaceholder: string;
  /** 时辰下拉项：中文原词 + 英文释义 + 钟点区间 */
  shichenOption: (zh: string, en: string, range: string) => string;
  /** 行内时辰名：中文原词 + 英文释义 */
  shichen: (zh: string, en: string) => string;
  ziQuestion: string;
  ziSame: string;
  ziSameHint: string;
  ziNext: string;
  ziNextHint: string;
  /** 排盘口径预览 */
  chartDate: (y: number, m: number, d: number, shichen: string) => string;
  chartDateLate: string;
  // ── 性别 ──────────────────────────────────────────────
  genderLabel: string;
  gender: Record<Gender, string>;
  // ── 星册 ──────────────────────────────────────────────
  libraryTitle: string;
  libraryCount: (n: number) => string;
  libraryNote: string;
  /** 存满时的补充说明（接在 libraryNote 后面） */
  libraryFull: (n: number) => string;
  libraryClear: string;
  libraryClearConfirm: string;
  libraryEmpty: string;
  /** 档案行里的日期 */
  entryDate: (y: number, m: number, d: number) => string;
  /** 档案行里的时辰 */
  entryTimeShichen: (zh: string, en: string) => string;
  fillBack: (label: string) => string;
  fillBackTitle: string;
  /** 档案行上的「命盘」直达链接 */
  viewChart: string;
  viewChartTitle: string;
  rename: (label: string) => string;
  renameTitle: string;
  remove: (label: string) => string;
  removeTitle: string;
  renamePrompt: string;
  /** 回填成功的浮层提示 */
  filledBack: (label: string) => string;
  /** 表单已有内容、回填将覆盖时的确认 */
  overwriteConfirm: string;
  /** 删除档案后的撤销条 */
  removedProfile: (label: string) => string;
  /** 清空星册后的撤销条 */
  clearedLibrary: (n: number) => string;
  undo: string;
  // ── 日期下拉 ──────────────────────────────────────────
  ariaYear: string;
  ariaMonth: string;
  ariaDay: string;
  optionYear: string;
  optionMonth: string;
  optionDay: string;
  /** 换月后「日」被清掉时的就地提示 */
  dayCleared: (month: number, maxDay: number) => string;
  yearOption: (y: number) => string;
  monthOption: (m: number) => string;
  dayOption: (d: number) => string;
  // ── 校验错误（文案与 lib/birth.ts 的 errorCode 一一对应）────────
  errors: Record<BirthErrorCode, (arg?: string) => string>;
  // ── 页面 ──────────────────────────────────────────────
  pageTitle: string;
  backLink: string;
}

const ZH: FormCopy = {
  submit: '排出我的命盘',
  submitting: '排盘中…',
  topicTitle: {
    career: '先排张盘，看看事业',
    love: '先排张盘，看看感情',
    wealth: '先排张盘，看看财运',
    liunian: '先排张盘，看看流年',
  },
  askDate: '你哪天出厂的？啊，出生的！',
  dateReply: (m, d) => m === 2 && d === 29
    ? '闰日！这天可得圈个大红圈！'
    : `${m} 月 ${d} 日！蛋糕能分我一口吗？`,
  askTime: '那天几点呀？我把钟都抱来了！',
  askMidnight: '嘀嗒，嘀嗒，过没过午夜？',
  timeReply: (hour) => [
    '子时！和我一样是夜猫子？',
    '丑时！我还在充电呢。',
    '寅时！你比闹钟还早！',
    '卯时！太阳刚要打卡。',
    '辰时！赶上第一笼包子！',
    '巳时！上午茶时间到！',
    '午时！正好赶上开饭！',
    '未时！我午睡的点儿。',
    '申时！该吃点心啦！',
    '酉时！我都闻到饭香了。',
    '戌时！饭后散步去？',
    '亥时！我该插充电线了。',
  ][hour],
  askName: '我给大师递个条儿，怎么称呼你？',
  greet: (name) => `${name}，老夫的印章准备好啦！`,
  ready: '小家伙写好了。来，开盘！',
  robot: '小机器人',
  master: '大师',
  steps: ['生日', '时辰', '开盘'],
  next: ['再报时辰', '记好了'],
  previous: '上一步',
  quick: '快速填写',
  guided: '跟着小机器人填',
  guest: '有缘人',
  edit: (field) => `修改${field}`,
  timeRequired: '请填写出生钟点',
  nameLabel: '昵称（可选）',
  namePlaceholder: '怎么称呼你？',
  dateLabel: '出生日期（公历）',
  yearNotCovered: '这一年暂时没有解读，仍可排盘看十二宫。',
  partTime: '时辰',
  timeLabel: '出生时间',
  modeShichen: '按时辰',
  modeClock: '按钟点',
  shichenAria: '时辰',
  clockAria: '出生钟点',
  shichenPlaceholder: '选一个出生时间段',
  shichenOption: (zh, _en, range) => `${zh}时（${range}）`,
  shichen: (zh, _en) => `${zh}时`,
  ziQuestion: '子时跨零点，你出生在哪一段？',
  ziSame: '当日子时',
  ziSameHint: '00:00–00:59',
  ziNext: '晚子时',
  ziNextHint: '23:00–23:59',
  chartDate: (y, m, d, shichen) => `将按 ${y} 年 ${m} 月 ${d} 日 ${shichen} 排盘`,
  chartDateLate: '（晚子时，已顺延到次日）',
  genderLabel: '性别',
  gender: { male: GENDER_LABEL.male, female: GENDER_LABEL.female },
  libraryTitle: '星册',
  libraryCount: (n) => `${n} 张`,
  libraryNote: '星册保存在此浏览器。',
  libraryFull: (n) => ` 最多存 ${n} 张，新存的会挤掉最早的一张。`,
  libraryClear: '清空',
  libraryClearConfirm: '清空全部已存命盘？',
  libraryEmpty: '排过的命盘会收在这里，方便下次接着看。',
  entryDate: (y, m, d) => `${y}年${m}月${d}日`,
  entryTimeShichen: (zh, _en) => `${zh}时`,
  fillBack: (label) => `回填「${label}」到表单`,
  fillBackTitle: '回填到表单修改',
  viewChart: '命盘',
  viewChartTitle: '直接查看这张命盘',
  rename: (label) => `重命名「${label}」`,
  renameTitle: '重命名',
  remove: (label) => `删除「${label}」`,
  removeTitle: '删除',
  renamePrompt: '给这张盘起个名字（如「妈妈的盘」）',
  filledBack: (label) => `已载入「${label}」，可修改后重新排盘`,
  overwriteConfirm: '表单里已有填写内容，载入这张盘会覆盖，继续？',
  removedProfile: (label) => `已删除「${label}」`,
  clearedLibrary: (n) => `已清空 ${n} 张盘`,
  undo: '撤销',
  ariaYear: '出生年份',
  ariaMonth: '出生月份',
  ariaDay: '出生日期',
  optionYear: '年',
  optionMonth: '月',
  optionDay: '日',
  dayCleared: (month, maxDay) => `${month} 月只有 ${maxDay} 天，「日」已清掉，请重新选择。`,
  yearOption: (y) => `${y}年`,
  monthOption: (m) => `${m}月`,
  dayOption: (d) => `${d}日`,
  errors: {
    'missing-date': () => '请填写完整的出生日期',
    'year-range': () => '出生年份需在 1900–2100 之间',
    'month-range': () => '出生月份需在 1–12 之间',
    'day-range': () => '出生日期需在 1–31 之间',
    'invalid-date': (date) => `该日期不存在：${date}`,
    'invalid-clock': () => '钟点需在 00:00–23:59 之间',
    'invalid-shichen': () => '时辰需在 0–11 之间',
    'missing-shichen': () => '请选择出生时辰',
  },
  pageTitle: '排一张新盘',
  backLink: '← 返回首页',
};

const EN: FormCopy = {
  submit: 'Cast my chart',
  submitting: 'Casting…',
  topicTitle: {
    career: 'Your career chart',
    love: 'Your love chart',
    wealth: 'Your wealth chart',
    liunian: 'Your annual chart',
  },
  askDate: 'When were you built? Oops, I mean born!',
  dateReply: (m, d) => m === 2 && d === 29
    ? 'Leap day! I’ll circle that one in red!'
    : `${MONTH_EN[m - 1]} ${d}! Can I have a slice of cake?`,
  askTime: 'What time was it? I brought a clock!',
  askMidnight: 'Tick tock! Before or after midnight?',
  timeReply: (hour) => [
    'Zi! A night owl like me?',
    'Chou! I’m still charging then.',
    'Yin! Earlier than my alarm!',
    'Mao! Time for sunrise.',
    'Chen! Just in time for hot buns!',
    'Si! Morning tea, anyone?',
    'Wu! Right in time for lunch!',
    'Wei! That’s my nap time.',
    'Shen! Time for a snack.',
    'You! I can smell dinner.',
    'Xu! Fancy an evening walk?',
    'Hai! Time to plug me in.',
  ][hour],
  askName: 'What name should I put on the note?',
  greet: (name) => `My seal is ready, ${name}!`,
  ready: 'All set! Let’s cast your chart.',
  robot: 'Little robot',
  master: 'Master',
  steps: ['Date', 'Time', 'Chart'],
  next: ['Add birth time', 'Continue'],
  previous: 'Back',
  quick: 'Quick form',
  guided: 'Follow the robot',
  guest: 'Friend',
  edit: (field) => `Edit ${field}`,
  timeRequired: 'Enter the time of birth',
  nameLabel: 'Name (optional)',
  namePlaceholder: 'Nickname',
  dateLabel: 'Date of birth (Gregorian)',
  yearNotCovered: 'No readings for this year yet. You can still cast a chart.',
  partTime: 'double-hour',
  timeLabel: 'Birth time',
  modeShichen: 'Two-hour slot',
  modeClock: 'Clock',
  shichenAria: 'Double-hour',
  clockAria: 'Time of birth',
  shichenPlaceholder: 'Select the double-hour',
  shichenOption: (zh, en, range) => `${zh}时 · ${en} (${range})`,
  shichen: (zh, en) => `${zh}时 · ${en}`,
  ziQuestion: 'The Zi hour crosses midnight — which part were you born in?',
  ziSame: 'Zi hour, same day',
  ziSameHint: '00:00–00:59',
  ziNext: 'Late Zi hour',
  ziNextHint: '23:00–23:59 · charted as the next day',
  chartDate: (y, m, d, shichen) => `Chart date: ${y}-${p2(m)}-${p2(d)}, ${shichen}`,
  chartDateLate: ' (late Zi hour — rolled over to the next day)',
  genderLabel: 'Gender',
  gender: { male: GENDER_LABEL_EN.male, female: GENDER_LABEL_EN.female },
  libraryTitle: 'Chart library',
  libraryCount: (n) => `${n} saved`,
  libraryNote: 'Your library is saved in this browser.',
  libraryFull: (n) => ` At most ${n} charts are kept; adding a new one drops the oldest.`,
  libraryClear: 'Clear',
  libraryClearConfirm: 'Clear all saved charts?',
  libraryEmpty: 'Charts you cast will show up here',
  entryDate: (y, m, d) => `${y}-${p2(m)}-${p2(d)}`,
  entryTimeShichen: (zh, en) => `${zh}时 · ${en}`,
  fillBack: (label) => `Load “${label}” back into the form`,
  fillBackTitle: 'Load into the form to edit',
  viewChart: 'Chart',
  viewChartTitle: 'Open this chart directly',
  rename: (label) => `Rename “${label}”`,
  renameTitle: 'Rename',
  remove: (label) => `Delete “${label}”`,
  removeTitle: 'Delete',
  renamePrompt: 'Name this chart (e.g. “Mom’s chart”)',
  filledBack: (label) => `Loaded “${label}” — edit it and cast again`,
  overwriteConfirm: 'The form has input already — loading this chart will overwrite it. Continue?',
  removedProfile: (label) => `Deleted “${label}”`,
  clearedLibrary: (n) => `Cleared ${n} charts`,
  undo: 'Undo',
  ariaYear: 'Birth year',
  ariaMonth: 'Birth month',
  ariaDay: 'Birth day',
  optionYear: 'Year',
  optionMonth: 'Month',
  optionDay: 'Day',
  dayCleared: (month, maxDay) => `${MONTH_EN[month - 1] ?? month} has only ${maxDay} days — the day was cleared, please pick again.`,
  yearOption: (y) => `${y}`,
  monthOption: (m) => MONTH_EN[m - 1] ?? `${m}`,
  dayOption: (d) => `${d}`,
  errors: {
    'missing-date': () => 'Please fill in the full date of birth',
    'year-range': () => 'Birth year must be between 1900 and 2100',
    'month-range': () => 'Birth month must be between 1 and 12',
    'day-range': () => 'Birth day must be between 1 and 31',
    'invalid-date': (date) => `That date does not exist: ${date}`,
    'invalid-clock': () => 'Time must be between 00:00 and 23:59',
    'invalid-shichen': () => 'Double-hour must be between 0 and 11',
    'missing-shichen': () => 'Please select the double-hour of birth',
  },
  pageTitle: 'Cast a new chart',
  backLink: '← Back home',
};

export const FORM_COPY: Record<Lang, FormCopy> = { zh: ZH, en: EN };
