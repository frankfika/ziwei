import { useEffect, useRef, useState } from 'react';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

function recognitionType() {
  type Constructor = new () => Recognition;
  const browser = window as Window & { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

// 识别期间独立显示预览。只有本次识别正常结束，才把文字追加到当前草稿。
export function useDictation(zh: boolean, session: string | null, append: (text: string) => void) {
  const recorder = useRef<Recognition | null>(null);
  const [phase, setPhase] = useState<'idle' | 'listening' | 'stopping'>('idle');
  const [preview, setPreview] = useState('');
  const [hint, setHint] = useState('');
  const active = phase !== 'idle';

  function cancel() {
    const current = recorder.current;
    recorder.current = null;
    current?.abort();
    setPhase('idle');
    setPreview('');
    setHint('');
  }

  useEffect(() => {
    cancel();
    function hide() {
      if (document.hidden) cancel();
    }
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      const current = recorder.current;
      recorder.current = null;
      current?.abort();
    };
  }, [session, zh]);

  useEffect(() => {
    if (!active) return;
    const timeout = window.setTimeout(() => {
      cancel();
      setHint(zh ? '听写超时，请再试一次。' : 'Dictation timed out. Please try again.');
    }, phase === 'stopping' ? 8000 : 60000);
    return () => clearTimeout(timeout);
  }, [active, phase, zh]);

  function toggle() {
    if (!session) return;
    const Voice = recognitionType();
    if (!Voice) {
      setHint(zh ? '这里暂不支持语音识别，可以用手机键盘上的麦克风听写。' : 'Try the microphone on your phone keyboard instead.');
      return;
    }
    try {
      if (recorder.current) {
        setPhase('stopping');
        recorder.current.stop();
        return;
      }
      const voice = new Voice();
      let transcript = '';
      recorder.current = voice;
      voice.lang = zh ? 'zh-CN' : 'en-US';
      voice.interimResults = true;
      voice.continuous = false;
      voice.onresult = event => {
        if (recorder.current !== voice) return;
        transcript = Array.from(event.results, result => result[0]?.transcript ?? '').join('').trim();
        setPreview(transcript);
      };
      voice.onerror = ({ error }) => {
        if (recorder.current !== voice) return;
        cancel();
        if (error === 'not-allowed' || error === 'service-not-allowed') {
          setHint(zh ? '请允许浏览器使用麦克风和语音识别，或直接打字。' : 'Allow microphone and speech access, or type instead.');
        } else if (error === 'no-speech') {
          setHint(zh ? '没听清，再说一次吧。' : 'No speech detected. Try again.');
        } else {
          setHint(zh ? '语音识别暂不可用，可以用键盘听写或打字。' : 'Speech unavailable. Try keyboard dictation or type instead.');
        }
      };
      voice.onend = () => {
        if (recorder.current !== voice) return;
        recorder.current = null;
        setPreview('');
        setPhase('idle');
        if (transcript) {
          append(transcript);
          setHint(zh ? '听写好了，核对后再发送。' : 'Review your words before sending.');
        } else setHint(zh ? '没听清，再说一次吧。' : 'No speech detected. Try again.');
      };
      setHint('');
      setPhase('listening');
      voice.start();
    } catch {
      cancel();
      setHint(zh ? '无法使用麦克风，请检查浏览器权限。' : 'Check microphone permissions.');
    }
  }

  const status = phase === 'listening' ? (zh ? '正在听，点方块结束' : 'Listening. Tap stop to finish.')
    : phase === 'stopping' ? (zh ? '正在转成文字…' : 'Transcribing…') : hint;
  return { toggle, cancel, active, stopping: phase === 'stopping', preview, status, clear: () => setHint('') };
}
