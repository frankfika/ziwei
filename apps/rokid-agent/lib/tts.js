/**
 * 语音播报 —— 解读朗读与交互反馈的出声通道。
 *
 * 依据官方 AIUI 文档（apis/ai.md）：
 *  · `speechSynthesis.speak(utterance, mode)`，mode 只有 `'enqueue'`（默认）与 `'immediate'`；
 *  · **没有** `cancel()` / 播报完成事件 —— 已经开始的播报停不下来，只能被 `'immediate'` 顶掉；
 *  · `wx.speech.playTTS(text)` 是兼容兜底。
 *
 * 旧实现用了不存在的 mode `'replace'`，并且先走 wx 再走 Web，
 * 还靠「字数 × 180ms」估算时长自己排队 —— 估不准就叠声或丢句。
 * 现在交给宿主自己的队列：replace（默认）= `'immediate'` 打断当前；`replace: false` = `'enqueue'` 接在后面。
 *
 * ⚠️ 因为停不下来，长正文**只念开头一段**（见 `MAX_SPOKEN_CHARS`），完整内容在屏幕上。
 */

import { wxNow } from './wx-host.js';

/** 一次最多念多少字（停不下来的播报不能太长） */
export const MAX_SPOKEN_CHARS = 240;

/**
 * 截到一个句子边界，最多 `max` 字。
 *
 * @param {string} text
 * @param {number} [max]
 * @returns {string}
 */
export function clipForSpeech(text, max = MAX_SPOKEN_CHARS) {
  const content = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (content.length <= max) return content;
  const head = content.slice(0, max);
  const cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'), head.lastIndexOf('；'));
  return (cut >= max * 0.4 ? head.slice(0, cut + 1) : head) + '……完整内容请看屏幕。';
}

/**
 * 播报一段文字。永不抛错 —— 播报失败不能影响主流程。
 *
 * @param {string} text
 * @param {{ replace?: boolean }} [options] replace=false 时排在当前播报之后
 * @returns {boolean} 是否交给了宿主
 */
export function speak(text, options = {}) {
  const content = clipForSpeech(text);
  if (!content) return false;
  const mode = options.replace === false ? 'enqueue' : 'immediate';

  try {
    if (typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined') {
      const synth = /** @type {any} */ (speechSynthesis);
      synth.speak(new SpeechSynthesisUtterance(content), mode);
      return true;
    }
  } catch (err) {
    /* 落到 wx */
  }

  try {
    const wx = wxNow();
    if (wx && wx.speech && typeof wx.speech.playTTS === 'function') {
      wx.speech.playTTS(content);
      return true;
    }
  } catch (err) {
    /* 静默失败 */
  }
  return false;
}

/**
 * 尽力停止播报。
 *
 * 官方 API 没有 cancel；运行时若提供了就调用，否则什么也不做
 * （下一次 `speak()` 的 `'immediate'` 会顶掉当前播报）。
 */
export function stopSpeaking() {
  try {
    const synth = /** @type {any} */ (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null);
    if (synth && typeof synth.cancel === 'function') synth.cancel();
  } catch (err) {
    /* ignore */
  }
}
