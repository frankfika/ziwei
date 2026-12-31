import { cookies } from 'next/headers';
import HomeChat from '@/components/HomeChat';
import { describeProviderEnv, readProviderEnv } from '@ziwei/ask';
import { langFromCookie } from '@/lib/langServer';
import { CHAT_COPY } from '@/lib/chatCopy';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const errorKey = typeof sp.error === 'string' ? sp.error : '';
  // 语言来自 cookie（切语言时写入）：首页标题与错误提示跟着语言走
  const jar = await cookies();
  const copy = CHAT_COPY[langFromCookie(jar.get('ziwei_lang')?.value)];
  const errorText =
    errorKey === 'year'
      ? copy.errorYear
      : errorKey === 'month'
        ? copy.errorMonth
        : errorKey === 'day'
          ? copy.errorDay
          : errorKey === 'date'
            ? copy.errorDate
            : errorKey === 'clock'
              ? copy.errorClock
              : errorKey === 'shichen'
                ? copy.errorShichen
                : '';

  const provider = describeProviderEnv();
  const serverModel = provider.ok ? readProviderEnv().model : undefined;

  return (
    <HomeChat
      chatOpen={sp.view === 'chat'}
      providerConfigured={provider.ok}
      serverModel={serverModel}
      errorText={errorText}
    />
  );
}
