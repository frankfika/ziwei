'use client';

import { useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import Link from 'next/link';
import { startChart } from '@/app/actions';
import DateSelects from './DateSelects';
import { chartUrl, MAX_ENTRIES, useHistory, type HistoryEntry } from '@/lib/history';
import {
  type BirthFormState,
  EMPTY_FORM,
  SHICHEN_NAMES,
  SHICHEN_NAMES_EN,
  SHICHEN_RANGES,
  clockToShichen,
  formatClock,
  formatDate,
  resolveForm,
  shichenToClock,
} from '@/lib/birth';
import { topicUrl, type ChartTopic } from '@/lib/chartTopic';
import { FORM_COPY } from '@/lib/formCopy';
import { useLang } from '@/lib/lang';
import { preferredScrollBehavior } from '@/lib/motion';
import styles from './BirthForm.module.css';

export type { BirthFormState };

// 切到钟点时不要默认填正午。尚未选时辰，也未输入过钟点，就让时间保持空白。
const BLANK = { ...EMPTY_FORM, clockHour: '', clockMinute: '' };

const STEPS = ['date', 'time', 'who'] as const;
const POSES = ['birthday', 'clock', 'name', 'seal'] as const;
// 与 timeReply 的十二时辰台词一一对应，子时从「夜猫子」开始。
const HOUR_MOODS = [
  'cat', 'sleep', 'dizzy', 'work', 'love', 'cool',
  'love', 'sleep', 'cool', 'love', 'travel', 'sleep',
] as const;
type Step = 0 | 1 | 2;

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  const [lang] = useLang();
  const copy = FORM_COPY[lang];
  return (
    <button
      type="submit"
      className={styles.submit}
      disabled={pending}
      aria-busy={pending}
      aria-describedby="chart-submit-status"
    >
      {pending ? copy.submitting : label}
      <svg viewBox="0 0 28 20" width="28" height="20" fill="none" aria-hidden="true">
        <path d="M2 11 Q14 10 25 10 M16 2 L25 10 L16 18" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

export default function BirthForm({
  indexedYears = [],
  initialForm,
  errorText = '',
  topic,
}: {
  indexedYears?: number[];
  initialForm?: Partial<BirthFormState>;
  errorText?: string;
  topic?: ChartTopic;
}) {
  const [form, setForm] = useState<BirthFormState>(() => ({ ...BLANK, ...initialForm }));
  const [attempted, setAttempted] = useState(false);
  const [step, setStep] = useState<Step>(0);
  const [quick, setQuick] = useState(!!errorText);
  const [edited, setEdited] = useState(false);
  const [signed, setSigned] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [lang] = useLang();
  const copy = FORM_COPY[lang];
  const { history, ready, save, remove, restore, rename, clear } = useHistory();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 6000 : 2200);
    return () => clearTimeout(timer);
  }, [toast]);

  // 星册与录入共用状态，但不同时摆在屏幕上。
  useEffect(() => {
    const sync = () => setLibraryOpen(window.location.hash === '#history-heading');
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  function returnToForm() {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setLibraryOpen(false);
    requestAnimationFrame(() => document.getElementById('birth-title')?.focus());
  }

  const patch = (next: Partial<BirthFormState>) => {
    setForm((prev) => ({ ...prev, ...next }));
    setEdited(true);
  };

  const hasClock = form.clockHour !== '' && form.clockMinute !== '';
  const clock = hasClock ? clockToShichen(Number(form.clockHour), Number(form.clockMinute)) : null;
  const switchToClock = () => {
    if (form.timeMode === 'clock') return;
    // 反复切换时保留用户输入的具体分钟，时辰变了才改用代表钟点。
    if (form.shichen === '' || (clock?.shichen === form.shichen && (form.shichen !== 0 || form.ziVariant === clock.variant))) {
      patch({ timeMode: 'clock' });
      return;
    }
    const c = shichenToClock(form.shichen, form.ziVariant);
    patch({ timeMode: 'clock', clockHour: String(c.hour), clockMinute: String(c.minute) });
  };
  const switchToShichen = () => {
    if (form.timeMode === 'shichen') return;
    patch({ timeMode: 'shichen', shichen: clock?.shichen ?? '', ziVariant: clock?.variant ?? 'same' });
  };

  const showStep = (next: Step, asForm = false) => {
    setQuick(asForm);
    setStep(next);
    setAttempted(false);
    document.getElementById('main-content')?.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
    requestAnimationFrame(() => document.getElementById('birth-title')?.focus({ preventScroll: true }));
  };

  const onPickHistory = (entry: HistoryEntry) => {
    const pristine = (Object.keys(BLANK) as (keyof BirthFormState)[]).every((key) => form[key] === BLANK[key]);
    if (!pristine && !window.confirm(copy.overwriteConfirm)) return;
    returnToForm();
    patch(entry.form);
    setSigned(true);
    const valid = resolveForm(entry.form).ok && (entry.form.timeMode !== 'clock' ||
      (entry.form.clockHour !== '' && entry.form.clockMinute !== ''));
    showStep(valid ? 2 : 0, quick);
    setToast({ text: copy.filledBack(entry.label) });
  };

  // resolveForm 供多处调用，空钟点会被 Number('') 当作零点。此处单独拦截空值。
  const result = resolveForm(form);
  const error = result.errorCode ?? (form.timeMode === 'clock' && !hasClock ? 'invalid-clock' : undefined);
  const dateError = error && !['missing-shichen', 'invalid-shichen', 'invalid-clock'].includes(error);
  const preview = !error ? result.resolved : undefined;
  const yearNotCovered =
    form.year.length === 4 && indexedYears.length > 0 &&
    Number(form.year) >= 1900 && Number(form.year) <= 2100 &&
    !indexedYears.includes(Number(form.year));

  const final = quick || step === 2;
  const firstIncomplete = dateError ? 0 : error ? 1 : 2;
  const stage = quick ? (error ? firstIncomplete : 3) : step === 2 && signed ? 3 : step;
  const stepName = quick ? 'quick' : STEPS[step];
  const advance = (event: React.FormEvent<HTMLFormElement>) => {
    // 分镜只切换可见字段。到最后一幕或快速模式，才把原始表单交给 Server Action。
    if (error && (dateError || quick || step !== 0)) {
      event.preventDefault();
      setAttempted(true);
      if (dateError) {
        const id = !form.year || error === 'year-range' ? 'zi-date' :
          !form.month || error === 'month-range' ? 'zi-date-month' : 'zi-date-day';
        document.getElementById(id)?.focus();
      } else if (form.timeMode === 'clock' || quick) {
        document.getElementById(form.timeMode === 'clock' ? 'zi-clock' : 'zi-shichen')?.focus();
      } else {
        event.currentTarget.querySelector<HTMLButtonElement>('[data-hour]')?.focus();
      }
      return;
    }
    if (!final) {
      event.preventDefault();
      showStep(step === 0 && !preview ? 1 : 2);
    }
  };

  const handleSubmit = async (formData: FormData) => {
    if (!final || error) return;
    save(form);
    await startChart(formData);
  };

  const alert = (!edited && errorText) || (attempted && error && copy.errors[error](
    error === 'invalid-date' ? formatDate(Number(form.year), Number(form.month), Number(form.day)) : undefined,
  ));
  const fieldAlert = alert && (
    <p className={styles.note} role="alert">
      {error === 'invalid-clock' && !hasClock ? copy.timeRequired : alert}
    </p>
  );
  const name = form.name.trim();
  const shortName = name && name.length <= (lang === 'zh' ? 6 : 12) ? name : copy.guest;
  const line = [
    dateError ? copy.askDate : copy.dateReply(Number(form.month), Number(form.day)),
    form.shichen === 0 && form.timeMode === 'shichen' ? copy.askMidnight : copy.askTime,
    preview ? copy.timeReply(preview.hour) : copy.askName,
    name ? copy.greet(shortName) : copy.ready,
  ][stage];
  const speaker = stage === 3 ? copy.master : copy.robot;
  const pose = libraryOpen ? 'name' : POSES[stage];
  const mood = libraryOpen ? undefined
    : alert && (dateError || stage === 1) ? 'warning'
    : stage === 1 && form.timeMode === 'shichen' && form.shichen === 0 ? 'dizzy'
    : stage === 2 && preview ? HOUR_MOODS[preview.hour]
    : undefined;
  const pickHour = stepName === 'time' && form.timeMode === 'shichen';
  const birthTime = preview && (form.timeMode === 'clock'
    ? formatClock(Number(form.clockHour), Number(form.clockMinute))
    : preview.hour === 0 ? (preview.lateZi ? copy.ziNext : copy.ziSame)
      : copy.shichen(SHICHEN_NAMES[preview.hour], SHICHEN_NAMES_EN[preview.hour]));

  return (
    <div className={styles.page} lang={lang}>
      <div className={styles.scene}>
        <div aria-live="polite" aria-atomic="true">
          <p className={styles.bubble} key={stage}>
            {libraryOpen ? (lang === 'zh' ? '你的小本本，我收好啦！' : 'Your charts are here!') :
              <><span className="sr-only">{speaker} </span>{line}</>}
          </p>
        </div>
        <span key={mood ?? pose} className={mood ? 'reaction' : 'actor'} data-pose={pose} data-mood={mood} aria-hidden="true" />
      </div>

      <form id="birth-form" hidden={libraryOpen} data-step={stepName} action={handleSubmit} onSubmit={advance} className={styles.card} noValidate>
        {topic && <input type="hidden" name="topic" value={topic} />}
        <div className={styles.head}>
          <h1 id="birth-title" tabIndex={-1}>
            {topic && <span className="charm" data-charm={topic} aria-hidden="true" />}
            {topic ? copy.topicTitle[topic] : copy.pageTitle}
            {!quick && <span className="sr-only"> {step + 1}/3 {copy.steps[step]}</span>}
          </h1>
          <button id="birth-mode" type="button" onClick={() => showStep(firstIncomplete, !quick)}>
            {quick ? copy.guided : copy.quick}
          </button>
        </div>
        {!quick && (
          <ol className={styles.progress}>
            {copy.steps.map((title, i) => (
              <li key={STEPS[i]}>
                <button
                  type="button"
                  disabled={i >= step}
                  aria-current={i === step ? 'step' : undefined}
                  title={i < step ? copy.edit(title) : undefined}
                  onClick={() => showStep(i as Step)}
                >
                  <span aria-hidden="true">{i < step ? '✓' : i + 1}</span>
                  {i < step ? (
                    <>
                      <span className="sr-only">{copy.edit(title)} </span>
                      {i === 0 ? `${form.year}.${form.month}.${form.day}` : birthTime}
                    </>
                  ) : title}
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className={styles.date} hidden={!quick && step !== 0}>
          <label htmlFor="zi-date">{copy.dateLabel}</label>
          <DateSelects
            id="zi-date"
            yearMin={indexedYears[0]}
            yearMax={indexedYears.at(-1)}
            value={{ year: form.year, month: form.month, day: form.day }}
            onChange={patch}
          />
          <input type="hidden" name="year" value={form.year} />
          <input type="hidden" name="month" value={form.month} />
          <input type="hidden" name="day" value={form.day} />
          {dateError && fieldAlert}
          {yearNotCovered && (
            <p className={styles.note} data-year-coverage="miss" role="status">{copy.yearNotCovered}</p>
          )}
        </div>

        <div hidden={!quick && step !== 1}>
          <div className={styles.timeHead}>
            <span id="birth-time-label">{copy.timeLabel}</span>
            <div role="group" aria-labelledby="birth-time-label" className={styles.modes}>
              <button type="button" aria-pressed={form.timeMode === 'shichen'} onClick={switchToShichen}>
                {copy.modeShichen}
              </button>
              <button id="birth-clock-mode" type="button" aria-pressed={form.timeMode === 'clock'} onClick={switchToClock}>
                {copy.modeClock}
              </button>
            </div>
          </div>
          <input type="hidden" name="timeMode" value={form.timeMode} />
          <input type="hidden" name="shichen" value={form.shichen} />
          <input type="hidden" name="ziVariant" value={form.ziVariant} />

          {form.timeMode === 'shichen' ? (
            <>
              {quick ? (
                <select
                  id="zi-shichen"
                  aria-label={copy.shichenAria}
                  value={form.shichen}
                  onChange={(e) => patch({ shichen: Number(e.target.value) })}
                >
                  <option value="" disabled>{copy.shichenPlaceholder}</option>
                  {SHICHEN_NAMES.map((name, i) => (
                    <option key={name} value={i}>
                      {copy.shichenOption(name, SHICHEN_NAMES_EN[i], SHICHEN_RANGES[i])}
                    </option>
                  ))}
                </select>
              ) : (
                <div role="group" aria-label={copy.shichenAria} className={styles.hours}>
                  {SHICHEN_NAMES.map((char, i) => (
                    <button
                      key={char}
                      type="button"
                      data-hour={i}
                      aria-pressed={form.shichen === i}
                      aria-label={copy.shichenOption(char, SHICHEN_NAMES_EN[i], SHICHEN_RANGES[i])}
                      onClick={() => {
                        patch({ shichen: i });
                        if (i !== 0) {
                          showStep(2);
                        } else {
                          requestAnimationFrame(() => {
                            const section = document.getElementById('birth-zi');
                            section?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
                            section?.scrollIntoView({ block: 'nearest', behavior: preferredScrollBehavior() });
                          });
                        }
                      }}
                    >
                      {lang === 'zh' ? char + '时' : SHICHEN_NAMES_EN[i]}
                      <small>{SHICHEN_RANGES[i]}</small>
                    </button>
                  ))}
                </div>
              )}
              {form.shichen === 0 && (
                <fieldset id="birth-zi" className={styles.zi}>
                  <legend>{copy.ziQuestion}</legend>
                  <div className={styles.choices}>
                    {([
                      { key: 'same', label: copy.ziSame, hint: copy.ziSameHint },
                      { key: 'next', label: copy.ziNext, hint: copy.ziNextHint },
                    ] as const).map((opt) => (
                      <button
                        key={opt.key}
                        data-zi={opt.key}
                        type="button"
                        aria-pressed={form.ziVariant === opt.key}
                        onClick={() => {
                          patch({ ziVariant: opt.key });
                          if (!quick) showStep(2);
                        }}
                      >
                        {opt.label}{opt.key === 'next' && lang === 'zh' && '（次日排）'}
                        <small>{opt.hint}</small>
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
            </>
          ) : (
            <>
              <input
                id="zi-clock"
                aria-label={copy.clockAria}
                type="time"
                value={hasClock ? formatClock(Number(form.clockHour), Number(form.clockMinute)) : ''}
                onChange={(e) => {
                  const [clockHour = '', clockMinute = ''] = e.target.value.split(':');
                  patch({ clockHour, clockMinute });
                }}
              />
              <input type="hidden" name="clockHour" value={form.clockHour} />
              <input type="hidden" name="clockMinute" value={form.clockMinute} />
            </>
          )}
          {!dateError && fieldAlert}
        </div>

        <div className={styles.details} hidden={!quick && step !== 2}>
          <fieldset>
            <legend>{copy.genderLabel}</legend>
            <input type="hidden" name="gender" value={form.gender} />
            <div className={styles.choices}>
              {(['male', 'female'] as const).map((gender) => (
                <button
                  key={gender}
                  data-gender={gender}
                  type="button"
                  aria-pressed={form.gender === gender}
                  onClick={() => {
                    patch({ gender });
                    setSigned(true);
                  }}
                >
                  {copy.gender[gender]}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="zi-name">{copy.nameLabel}</label>
            <input
              id="zi-name"
              name="name"
              type="text"
              maxLength={24}
              autoComplete="nickname"
              enterKeyHint="go"
              autoCapitalize="words"
              spellCheck={false}
              placeholder={copy.namePlaceholder}
              value={form.name}
              onChange={(e) => {
                patch({ name: e.target.value });
                setSigned(true);
              }}
            />
          </div>
        </div>

        <div>
          <div id="chart-submit-status" className={styles.status} aria-live="polite">
            {!alert && !pickHour && preview && (final || step === 1) && (
              <p>
                {copy.chartDate(
                  preview.year,
                  preview.month,
                  preview.day,
                  copy.shichen(SHICHEN_NAMES[preview.hour], SHICHEN_NAMES_EN[preview.hour]),
                )}
                {preview.lateZi && copy.chartDateLate}
              </p>
            )}
          </div>
          <div className={styles.actions}>
            {!quick && step > 0 && (
              <button type="button" id="birth-prev" onClick={() => showStep((step - 1) as Step)}>
                {copy.previous}
              </button>
            )}
            {pickHour ? <span className={styles.tapHint}>{lang === 'zh' ? '点选时段就能继续' : 'Tap a time to continue'}</span> :
              <SubmitButton label={final ? copy.submit : copy.next[step === 1 || preview ? 1 : 0]} />}
          </div>
        </div>
      </form>

      <aside className={styles.library} hidden={!libraryOpen} aria-labelledby="history-heading">
        <div className="flex items-center justify-between gap-2">
          <h2 id="history-heading" tabIndex={-1}>
            {copy.libraryTitle}
            {history.length > 0 && <small>{copy.libraryCount(history.length)}</small>}
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!window.confirm(copy.libraryClearConfirm)) return;
                const victims = clear();
                if (victims.length > 0) {
                  setToast({
                    text: copy.clearedLibrary(victims.length),
                    undo: () => {
                      for (const v of victims) restore(v.id);
                      setToast(null);
                    },
                  });
                }
              }}
              className="min-h-11 px-2 text-xs text-ink-2"
            >
              {copy.libraryClear}
            </button>
          )}
        </div>

        {ready && history.length === 0 ? (
          <p className={styles.note}>{copy.libraryEmpty}</p>
        ) : (
          <ul id="history-list">
            {history.map((entry) => {
              const url = chartUrl(entry.form);
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    title={copy.fillBackTitle}
                    aria-label={copy.fillBack(entry.label)}
                    onClick={() => onPickHistory(entry)}
                    className={styles.profile}
                  >
                    <span>{entry.label}</span>
                    <small>
                      {copy.entryDate(Number(entry.form.year), Number(entry.form.month), Number(entry.form.day))}
                      {' · '}
                      {entry.form.timeMode === 'clock'
                        ? formatClock(Number(entry.form.clockHour), Number(entry.form.clockMinute))
                        : entry.form.shichen === ''
                          ? copy.partTime
                          : copy.entryTimeShichen(
                              SHICHEN_NAMES[entry.form.shichen],
                              SHICHEN_NAMES_EN[entry.form.shichen],
                            )}
                      {' · '}
                      {copy.gender[entry.form.gender]}
                    </small>
                  </button>
                  {url && (
                    <Link href={topic ? topicUrl(url, topic) : url} title={copy.viewChartTitle}>{copy.viewChart}</Link>
                  )}
                  <button
                    type="button"
                    aria-label={copy.rename(entry.label)}
                    title={copy.renameTitle}
                    onClick={() => {
                      const next = window.prompt(copy.renamePrompt, entry.label);
                      if (next !== null) rename(entry.id, next);
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                      <path d="M16 4a3 3 0 0 1 4 4L8 20l-5 1 1-5zM14 6l4 4" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label={copy.remove(entry.label)}
                    title={copy.removeTitle}
                    onClick={() => {
                      const victim = remove(entry.id);
                      if (victim) {
                        setToast({
                          text: copy.removedProfile(victim.label),
                          undo: () => {
                            restore(victim.id);
                            setToast(null);
                          },
                        });
                      }
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 6h18 M6 6l1 15h10l1-15 M9 6V3h6v3 M10 10v7 M14 10v7" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className={styles.note}>
          {copy.libraryNote}
          {history.length >= MAX_ENTRIES && copy.libraryFull(MAX_ENTRIES)}
        </p>
        <button type="button" className={styles.submit} onClick={returnToForm}>
          {edited ? (lang === 'zh' ? '回去接着填' : 'Resume entry') : copy.pageTitle}
        </button>
      </aside>

      <Link className={styles.back} href="/">{copy.backLink}</Link>
      {toast && (
        <div role="status" className={styles.toast}>
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={toast.undo}>{copy.undo}</button>
          )}
        </div>
      )}
    </div>
  );
}
