'use client';

/**
 * 合盘表单：两个人的生辰录入。
 *
 * - 支持 URL 参数回填（结果页「修改参数」回来不用重输）
 * - 星册档案一键填入：点名字就填好整组字段
 */

import { useMemo, useState } from 'react';
import DateSelects from './DateSelects';
import { useHistory, shortLabel } from '@/lib/history';
import { resolveForm, SHICHEN_NAMES, SHICHEN_RANGES } from '@/lib/birth';
import { useLang } from '@/lib/lang';
import { SITE_COPY } from '@/lib/siteCopy';
import styles from './SynastryForm.module.css';

export interface SynastryPerson {
  name: string;
  /** '' = 还没选（性别决定大限顺逆，不能默认假设） */
  gender: 'male' | 'female' | '';
  /** 年/月/日分开存，逐项选择的中间态不能丢 */
  year: string;
  month: string;
  day: string;
  /** 时辰序号；'' = 还没选（时辰决定整张盘） */
  hour: string;
}

interface SynastryFormProps {
  initialA?: Partial<SynastryPerson>;
  initialB?: Partial<SynastryPerson>;
}

const EMPTY: SynastryPerson = { name: '', gender: '', year: '', month: '', day: '', hour: '' };

export default function SynastryForm({ initialA, initialB }: SynastryFormProps) {
  const [lang] = useLang();
  const copy = SITE_COPY[lang];
  const { history } = useHistory();
  const [a, setA] = useState<SynastryPerson>({ ...EMPTY, ...initialA });
  const [b, setB] = useState<SynastryPerson>({ ...EMPTY, ...initialB });

  const fillFrom =
    (set: (p: SynastryPerson) => void) =>
    (id: string): void => {
      const entry = history.find((e) => e.id === id);
      if (!entry) return;
      const r = resolveForm(entry.form);
      if (!r.ok || !r.resolved) return;
      const { year, month, day, hour } = r.resolved;
      set({
        name: entry.form.name.trim(),
        gender: entry.form.gender,
        year: String(year),
        month: String(month),
        day: String(day),
        hour: String(hour),
      });
    };

  /** 星册里可用来填表的人的候选（按档案去重后） */
  const candidates = useMemo(
    () =>
      history
        .map((e) => {
          const r = resolveForm(e.form);
          return r.ok && r.resolved ? { id: e.id, label: e.label, short: shortLabel(e) } : null;
        })
        .filter((x) => x !== null),
    [history],
  );

  const complete = (p: SynastryPerson) =>
    !!(p.year && p.month && p.day && p.gender && p.hour);

  const toDate = (p: SynastryPerson) =>
    `${p.year}-${p.month.padStart(2, '0')}-${p.day.padStart(2, '0')}`;

  const submit = () => {
    if (!complete(a) || !complete(b)) return;
    const params = new URLSearchParams({
      an: a.name, ag: a.gender, ad: toDate(a), ah: a.hour,
      bn: b.name, bg: b.gender, bd: toDate(b), bh: b.hour,
    });
    window.location.href = `/synastry?${params.toString()}`;
  };

  const field = (
    person: SynastryPerson,
    set: (p: SynastryPerson) => void,
    prefix: 'a' | 'b',
  ) => (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
      <label className="block">
        <span className="field-label">{copy.formName}</span>
        <input
          name={`${prefix}n`}
          value={person.name}
          onChange={(e) => set({ ...person, name: e.target.value })}
          className="field-input"
          placeholder={prefix === 'a' ? copy.formNamePlaceholderA : copy.formNamePlaceholderB}
        />
      </label>
      <label className="block">
        <span className="field-label">{copy.formGender}</span>
        <select
          name={`${prefix}g`}
          value={person.gender}
          onChange={(e) => set({ ...person, gender: e.target.value as SynastryPerson['gender'] })}
          className="field-input"
        >
          <option value="" disabled>{copy.formSelect}</option>
          <option value="male">{copy.formMale}</option>
          <option value="female">{copy.formFemale}</option>
        </select>
      </label>
      <div className={styles.date}>
        <label htmlFor={`${prefix}-birth`} className="field-label">{copy.formBirthDate}</label>
        <DateSelects
          id={`${prefix}-birth`}
          value={{ year: person.year, month: person.month, day: person.day }}
          onChange={(v) => set({ ...person, year: v.year, month: v.month, day: v.day })}
        />
      </div>
      <label className="col-span-2">
        <span className="field-label">{copy.formBirthHour}</span>
        <select
          name={`${prefix}h`}
          value={person.hour}
          onChange={(e) => set({ ...person, hour: e.target.value })}
          className="field-input"
        >
          <option value="" disabled>{copy.formSelect}</option>
          {SHICHEN_NAMES.map((s, i) => (
            <option key={s} value={i}>
              {copy.shichenLabel(s)} · {SHICHEN_RANGES[i]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  return (
    <div className={styles.form} lang={lang} data-synastry-form>
      <header>
        <h1><span className="charm" data-charm="love" aria-hidden="true" />{copy.synTitle}</h1>
        <p>{copy.synIntro}</p>
      </header>
      {(['a', 'b'] as const).map((prefix, idx) => {
        const person = prefix === 'a' ? a : b;
        const set = prefix === 'a' ? setA : setB;
        return (
          <fieldset key={prefix} className={styles.person}>
            <legend>{lang === 'zh' ? (idx === 0 ? '我的生辰' : '对方的生辰') : (idx === 0 ? copy.synPersonA : copy.synPersonB)}</legend>
            {candidates.length > 0 && (
              <div className={styles.profiles}>
                <span className="text-xs text-ink-2">{copy.formFromProfiles}</span>
                {candidates.map((c) => (
                  <button
                    key={c.id}
                    title={c.label}
                    aria-label={c.label}
                    type="button"
                    onClick={() => fillFrom(set)(c.id)}
                    className="rounded-full border border-line bg-surface px-2 py-1 text-2xs leading-none text-ink-2 transition-colors hover:border-zhu hover:text-zhu focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zhu"
                  >
                    {c.short}
                  </button>
                ))}
              </div>
            )}
            {field(person, set, prefix)}
          </fieldset>
        );
      })}
      <button
        type="button"
        onClick={submit}
        disabled={!complete(a) || !complete(b)}
        className={styles.submit}
      >
        {copy.formSubmit}
      </button>
      <p className="text-center">
        {copy.formNote}
      </p>
    </div>
  );
}
