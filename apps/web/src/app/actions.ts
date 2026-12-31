'use server';

/**
 * 表单提交 —— 排盘口径的**权威**计算入口。
 *
 * 排盘日与时辰序号一律由引擎自带的 `resolveChartDate()` / `shichenFromClock()` 得出，
 * 浏览器端的镜像实现只用于表单内的实时预览，不参与最终计算。
 *
 * 校验失败：带着原表单值回跳 /new（不再弹去首页、不再丢表单）。
 */
import { redirect } from 'next/navigation';
import { resolveChartDate, shichenFromClock } from '@ziwei/chart-engine';
import { parseChartTopic, topicUrl } from '@/lib/chartTopic';

function str(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === 'string' ? v : '';
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** 把用户已填的内容原样带回 /new，配合 error 码恢复表单现场 */
function backToForm(code: string, formData: FormData): never {
  const params = new URLSearchParams({ error: code });
  const topic = parseChartTopic(formData.get('topic'));
  if (topic) params.set('topic', topic);
  for (const key of [
    'name', 'year', 'month', 'day',
    'timeMode', 'shichen', 'ziVariant',
    'clockHour', 'clockMinute', 'gender',
  ]) {
    const v = str(formData, key);
    if (v) params.set(key, v);
  }
  redirect(`/new?${params.toString()}`);
}

export async function startChart(formData: FormData): Promise<void> {
  const name = str(formData, 'name').trim();
  const year = Number(str(formData, 'year'));
  const month = Number(str(formData, 'month'));
  const day = Number(str(formData, 'day'));
  const timeMode = str(formData, 'timeMode') === 'clock' ? 'clock' : 'shichen';
  const shichen = Number(str(formData, 'shichen'));
  const ziVariant = str(formData, 'ziVariant') === 'next' ? 'next' : 'same';
  const clockHour = Number(str(formData, 'clockHour'));
  const clockMinute = Number(str(formData, 'clockMinute'));
  const gender = str(formData, 'gender') === 'female' ? 'female' : 'male';

  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    backToForm('year', formData);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    backToForm('month', formData);
  }
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    backToForm('day', formData);
  }
  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    backToForm('date', formData);
  }

  let chartYear = year;
  let chartMonth = month;
  let chartDay = day;
  let hour: number;
  let lateZi = false;

  if (timeMode === 'clock') {
    if (
      !str(formData, 'clockHour') || !str(formData, 'clockMinute') ||
      !Number.isInteger(clockHour) || clockHour < 0 || clockHour > 23 ||
      !Number.isInteger(clockMinute) || clockMinute < 0 || clockMinute > 59
    ) {
      backToForm('clock', formData);
    }
    const r = resolveChartDate(year, month, day, clockHour, clockMinute);
    chartYear = r.year;
    chartMonth = r.month;
    chartDay = r.day;
    hour = r.hour;
    lateZi = chartYear !== year || chartMonth !== month || chartDay !== day;
  } else {
    if (str(formData, 'shichen') === '' || !Number.isInteger(shichen) || shichen < 0 || shichen > 11) {
      backToForm('shichen', formData);
    }
    if (shichen === 0 && ziVariant === 'next') {
      // 晚子时：按次日排盘（与钟点 23:xx 走同一条规则）
      const r = resolveChartDate(year, month, day, 23, 0);
      chartYear = r.year;
      chartMonth = r.month;
      chartDay = r.day;
      hour = r.hour;
      lateZi = true;
    } else {
      hour = shichen;
    }
  }

  // 兜底：确保时辰序号落在 0–11
  if (!Number.isInteger(hour) || hour < 0 || hour > 11) {
    hour = shichenFromClock(clockHour || 0, clockMinute || 0);
  }

  const params = new URLSearchParams({
    y: String(chartYear),
    m: String(chartMonth),
    d: String(chartDay),
    h: String(hour),
    g: gender,
  });
  if (name) params.set('n', name);
  if (lateZi) {
    params.set('late', '1');
    params.set('bd', `${year}-${pad(month)}-${pad(day)}`);
  }

  const chart = `/chart?${params.toString()}`;
  const topic = parseChartTopic(formData.get('topic'));
  // 首次开盘直接读总览。星册、分享等入口仍可直接看十二宫。
  redirect(topic ? topicUrl(chart, topic) : `${chart}&view=reading`);
}
