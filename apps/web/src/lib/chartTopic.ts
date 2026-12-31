const TOPICS = ['career', 'love', 'wealth', 'liunian'] as const;

export type ChartTopic = (typeof TOPICS)[number];
export type ReadingTopic = Exclude<ChartTopic, 'liunian'>;

/** 首页、排盘表单和命盘页只接受这些选题，不接收任意跳转地址。 */
export function parseChartTopic(value: unknown): ChartTopic | undefined {
  return TOPICS.find((topic) => topic === value);
}

/** chart 来自 chartUrl 或 startChart，已按晚子时规则校正。 */
export function topicUrl(chart: string | null, topic: ChartTopic): string {
  if (!chart?.startsWith('/chart?')) return `/new?topic=${topic}`;
  const params = new URLSearchParams(chart.slice('/chart?'.length).split('#')[0]);
  if (topic === 'liunian') {
    params.delete('topic');
    return `/report?${params}`;
  }
  params.set('topic', topic);
  return `/chart?${params}`;
}
