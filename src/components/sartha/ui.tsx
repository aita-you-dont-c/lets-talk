'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { Line, Person } from '@/types';
import { api, speak } from '@/lib/api';
import { curlPath, type CurlScript } from '@/lib/curl';
import { backTo, go, openLayer, replace, type Path } from '@/lib/router';
import {
  effectivePersonIds,
  fixLineMeaning,
  linkLinePerson,
  meaningOf,
  softDeleteLine,
  soundOf,
  wordKey,
  wordsOf,
} from '@/lib/storage/sartha';
import { updateDiary } from '@/lib/store';
import { everyone, jobOf, personLabel, theyOf } from '@/lib/view';
import { useApp, useCity } from './app-context';

export const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---- curls ---- */

interface CurlProps {
  script: CurlScript;
  x: number;
  y: number;
  size?: number;
  /** 0 = curl, 1 = letter */
  open?: number;
  turn?: number;
  colour: 'you' | 'them';
  width?: number;
}

export function Curl({ script, x, y, size = 1.15, open = 0, turn = 0, colour, width = 18 }: CurlProps) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${size})`}
      d={curlPath(script, open, turn)}
      fill="none"
      stroke={`var(--${colour})`}
      strokeWidth={width / size}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** The pair at rest: yours and theirs, facing each other. */
export function CurlsAtRest({ local }: { local?: CurlScript }) {
  const { uiLang } = useApp();
  return (
    <svg viewBox="30 18 300 220" aria-hidden="true">
      <Curl script={uiLang} x={100} y={165} colour="you" />
      <g transform="rotate(180 260 95)">
        <Curl script={local ?? 'kn'} x={260} y={95} colour="them" />
      </g>
    </svg>
  );
}

/* ---- lines: sound, meaning, local script ---- */

/** A line's sound, in the user's script. Words that have come through are blue. */
export function Sound({ line, plain }: { line: Pick<Line, 'nativeScript' | 'sound' | 'state'>; plain?: boolean }) {
  const { user, languageCode, known, soundLang } = useCity();
  const words = soundOf(line, languageCode, user).split(/\s+/).filter(Boolean);
  const native = line.nativeScript.split(/\s+/).filter((w) => wordKey(w));
  const paired = words.length === native.length;
  const all = line.state === 'came_through' || wordsOf(line.nativeScript).every((w) => known.has(w));
  const blue = (i: number) => !plain && (all || (paired && known.has(wordKey(native[i]))));
  return (
    <span lang={soundLang}>
      {words.map((word, i) => (
        <span key={i} className={blue(i) ? 'hit' : undefined}>
          {i ? ' ' : ''}
          {word}
        </span>
      ))}
    </span>
  );
}

/**
 * Widens the "who said it" column of the line rows inside `box` to its widest word (at least 78px, at most
 * 45% of the row), so a label such as வியாபாரி or പച്ചക്കറിക്കാരൻ is never split inside a word. One width for
 * every row, so the lines stay aligned.
 */
export function useWhoColumn(box: RefObject<HTMLElement | null>, content: unknown) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      el.style.setProperty('--who', 'min-content');
      let widest = 78;
      for (const w of el.querySelectorAll<HTMLElement>('.ln .w')) widest = Math.max(widest, Math.ceil(w.getBoundingClientRect().width));
      el.style.setProperty('--who', `${Math.min(widest, Math.floor(el.clientWidth * 0.45))}px`);
    };
    fit();
    let on = true;
    void document.fonts?.ready.then(() => on && fit());
    window.addEventListener('resize', fit);
    return () => {
      on = false;
      window.removeEventListener('resize', fit);
    };
  }, [box, content]);
}

/** One line, everywhere it appears. Opens it in Practise; optional trailing button manages it. */
export function LineRow({
  line,
  person,
  how,
  plain,
  onMore,
}: {
  line: Line;
  person: Person;
  how?: string;
  plain?: boolean;
  onMore?: (line: Line) => void;
}) {
  const { user, languageCode, lang, t } = useCity();
  const inner = (
    <button
      type="button"
      className={`ln ${plain ? 'plain' : ''}`}
      style={onMore ? { flex: 1, minWidth: 0, borderBottom: 0 } : undefined}
      onClick={() => go(`/practise/${person.id}/${line.id}`)}
    >
      {!plain && <span className="w">{line.who === 'you' ? t('you') : theyOf(person, user)}</span>}
      <span style={{ minWidth: 0, overflowWrap: 'break-word' }}>
        <span className={`snd ${line.who === 'you' ? 'mine' : ''}`}>
          <Sound line={line} />
        </span>
        <span className="mn">{meaningOf(line, user)}</span>
        <span className="scr" lang={lang}>
          {line.nativeScript}
        </span>
        {how && <span className="how">{how}</span>}
      </span>
    </button>
  );

  if (!onMore) return inner;

  const lineDesc = meaningOf(line, user) || soundOf(line, languageCode, user);
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', borderBottom: '1px solid var(--line)' }}>
      {inner}
      <button
        type="button"
        aria-label={`${t('moreLine')}: ${lineDesc}`}
        onClick={() => onMore(line)}
        style={{
          flex: 'none',
          width: 48,
          minWidth: 48,
          minHeight: 48,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--soft)',
          fontSize: 22,
          letterSpacing: 1,
          textAlign: 'center',
        }}
      >
        ···
      </button>
    </div>
  );
}

/* ---- moving about ---- */

export function BackButton({ to, children }: { to: Path; children: ReactNode }) {
  return (
    <button type="button" className="backb" onClick={() => backTo(to)}>
      {children}
    </button>
  );
}

/** Choices where one is on. Arrow keys move between them. */
export function Choices({ label, children }: { label: string; children: ReactNode }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    all[(at + step + all.length) % all.length].focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

export function Choice({ on, onPick, children, note, lang }: {
  on: boolean;
  onPick: () => void;
  children: ReactNode;
  note?: string;
  lang?: string;
}) {
  return (
    <button type="button" className="pick" role="radio" aria-checked={on} onClick={onPick} lang={lang}>
      <i />
      <span>
        <b>{children}</b>
        {note && <span className="soft">{note}</span>}
      </span>
    </button>
  );
}

/* ---- layers over a screen ---- */

/** Something open over the screen. The phone's Back, Escape and close() all shut it. */
export function useLayer<T>() {
  const [value, setValue] = useState<T | null>(null);
  const closer = useRef<(() => void) | null>(null);
  const open = useCallback((next: T) => {
    setValue(next);
    closer.current ??= openLayer(() => {
      closer.current = null;
      setValue(null);
    });
  }, []);
  const close = useCallback(() => closer.current?.(), []);
  return { value, open, close };
}

export function Layer({ kind, label, onClose, children }: {
  kind: 'sheet' | 'hold';
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    const others = [...el.parentElement!.children].filter((x): x is HTMLElement => x !== el && x instanceof HTMLElement);
    const before = document.activeElement as HTMLElement | null;
    others.forEach((x) => (x.inert = true));
    if (!el.contains(document.activeElement)) el.querySelector<HTMLElement>('input,button')?.focus({ preventScroll: true });
    return () => {
      others.forEach((x) => (x.inert = false));
      before?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div ref={box} className={kind} role="dialog" aria-modal="true" aria-label={label} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      {children}
    </div>
  );
}

/* ---- line management sheet & 6-second undo bar ---- */

export function LineManageSheet({
  line,
  person,
  onClose,
  onDeleted,
}: {
  line: Line;
  person: Person;
  onClose: () => void;
  onDeleted: (line: Line) => void;
}) {
  const { diary, user, languageCode, lang, t } = useCity();
  const currentLine = diary.lines?.find((l) => l.id === line.id) ?? line;
  const [playing, setPlaying] = useState<'normal' | 'slow' | null>(null);
  const [audioErr, setAudioErr] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [typedMeaning, setTypedMeaning] = useState(() => meaningOf(currentLine, user));
  const [saving, setSaving] = useState(false);
  const [fixErr, setFixErr] = useState<string | null>(null);
  const [fixSaved, setFixSaved] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!fixSaved) return;
    const timer = window.setTimeout(() => setFixSaved(false), 3000);
    return () => window.clearTimeout(timer);
  }, [fixSaved]);

  const otherPeople = everyone(diary).filter((p) => p.id !== person.id);
  const linkedIds = effectivePersonIds(currentLine);
  const fixPrompt = currentLine.who === 'them' ? t('whatDidTheyMean') : t('fixAsk');

  const play = async (pace: number, kind: 'normal' | 'slow') => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPlaying(kind);
    setAudioErr(null);
    setFixSaved(false);
    const res = await speak(currentLine.nativeScript, languageCode, {
      mode: 'expressive',
      pace,
      signal: ctrl.signal,
    });
    if (abortRef.current === ctrl) abortRef.current = null;
    setPlaying(null);
    if (!res.ok && !ctrl.signal.aborted) {
      setAudioErr(
        t(
          res.reason === 'offline'
            ? 'noSoundOffline'
            : res.reason === 'limit'
              ? 'noSoundLimit'
              : res.reason === 'missing_key'
                ? 'missingKey'
                : 'noSound'
        )
      );
    }
  };

  const saveFix = async () => {
    const trimmed = typedMeaning.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setFixErr(null);
    setFixSaved(false);
    const res = await api.carry({
      diaryId: diary.id,
      city: diary.city,
      languageName: diary.languageName,
      languageCode,
      speaker: currentLine.who === 'them' ? 'local' : 'user',
      text: trimmed,
      scenario: `Talking to: ${jobOf(person)}`,
      userLanguage: user,
    });
    setSaving(false);
    if (!res.ok) {
      setFixErr(
        t(
          res.reason === 'offline'
            ? 'off1'
            : res.reason === 'limit'
              ? res.scope === 'session'
                ? 'limChat'
                : 'lim1'
              : res.reason === 'missing_key'
                ? 'missingKey'
                : 'failed'
        )
      );
      return;
    }
    const nextNative = res.data.nativeScript || res.data.translatedText || currentLine.nativeScript;
    updateDiary(diary.id, (d) =>
      fixLineMeaning(d, currentLine.id, {
        nativeScript: nextNative,
        meaning: trimmed,
        sound: res.data.soundBi ?? res.data.sound ?? res.data.romanized,
        user,
      })
    );
    setFixing(false);
    setFixSaved(true);
    announce(t('lineUpdated'));
  };

  const handleDelete = () => {
    abortRef.current?.abort();
    updateDiary(diary.id, (d) => softDeleteLine(d, currentLine.id));
    onDeleted(currentLine);
    onClose();
  };

  const handlePractise = () => {
    abortRef.current?.abort();
    // Replace the layer history entry so Back from Practise returns cleanly to the list.
    replace(`/practise/${person.id}/${currentLine.id}`);
  };

  return (
    <Layer
      kind="sheet"
      label={t('moreLine')}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <div className="top" style={{ borderBottom: '1px solid var(--line)' }}>
        <b style={{ fontWeight: 600 }}>{fixing ? t('fixMeaning') : t('moreLine')}</b>
        <button
          type="button"
          className="link"
          disabled={saving}
          onClick={() => {
            if (fixing) {
              setFixing(false);
              setFixErr(null);
            } else {
              onClose();
            }
          }}
        >
          {t(fixing ? 'cancel' : 'close')}
        </button>
      </div>
      <div className="scroll">
        <div style={{ padding: '12px 0', borderBottom: '1px solid var(--line)' }}>
          <span className={`snd ${currentLine.who === 'you' ? 'mine' : ''}`}>
            <Sound line={currentLine} />
          </span>
          <span className="mn">{meaningOf(currentLine, user)}</span>
          <span className="scr" lang={lang}>
            {currentLine.nativeScript}
          </span>
          {audioErr && (
            <p className="soft" role="status" style={{ marginTop: 6 }}>
              {audioErr}
            </p>
          )}
          {fixSaved && !fixing && (
            <p className="soft" role="status" style={{ marginTop: 6 }}>
              {t('lineUpdated')}
            </p>
          )}
        </div>

        {fixing ? (
          <div style={{ paddingTop: 14 }}>
            <label htmlFor="line-fix-meaning" className="soft" style={{ display: 'block', marginBottom: 8 }}>
              {fixPrompt}
            </label>
            <input
              id="line-fix-meaning"
              className="field"
              placeholder={fixPrompt}
              value={typedMeaning}
              maxLength={140}
              autoComplete="off"
              onChange={(e) => setTypedMeaning(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void saveFix();
              }}
            />
            {fixErr && (
              <p role="alert" style={{ marginTop: 8, color: 'var(--ink)' }}>
                {fixErr}
              </p>
            )}
            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn main"
                style={{ width: '100%' }}
                disabled={saving || !typedMeaning.trim()}
                onClick={() => void saveFix()}
              >
                {t(saving ? 'updatingLine' : 'fixSave')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="opt"
              style={{ minHeight: 48 }}
              disabled={playing !== null}
              onClick={() => void play(1.0, 'normal')}
            >
              <b>{t(playing === 'normal' ? 'playingAudio' : 'hear')}</b>
            </button>
            <button
              type="button"
              className="opt"
              style={{ minHeight: 48 }}
              disabled={playing !== null}
              onClick={() => void play(0.82, 'slow')}
            >
              <b>{t(playing === 'slow' ? 'playingAudio' : 'hearSlowly')}</b>
            </button>
            <button type="button" className="opt" style={{ minHeight: 48 }} onClick={handlePractise}>
              <b>{t('practise')}</b>
            </button>
            <button
              type="button"
              className="opt"
              style={{ minHeight: 48 }}
              onClick={() => {
                setTypedMeaning(meaningOf(currentLine, user));
                setFixErr(null);
                setFixSaved(false);
                setFixing(true);
              }}
            >
              <b>{t('fixMeaning')}</b>
            </button>

            {otherPeople.length > 0 && (
              <div style={{ paddingTop: 14 }}>
                <p className="soft" style={{ paddingBottom: 6, borderBottom: '1px solid var(--line)' }}>
                  {t('alsoUseWith')}
                </p>
                {otherPeople.map((p) => {
                  const linked = linkedIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className="pick multi"
                      aria-pressed={linked}
                      style={{ minHeight: 48 }}
                      onClick={() => updateDiary(diary.id, (d) => linkLinePerson(d, currentLine.id, p.id))}
                    >
                      <i aria-hidden="true" />
                      <span>
                        <b>{personLabel(p, user)}</b>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              className="opt"
              style={{
                minHeight: 48,
                borderBottom: 0,
                marginTop: 14,
                paddingTop: 14,
                borderTop: '1px solid var(--line)',
              }}
              onClick={handleDelete}
            >
              <b>{t('deleteLine')}</b>
            </button>
          </>
        )}
      </div>
    </Layer>
  );
}

export function DeletedLineUndoBar({
  deletedLine,
  deletedLines,
  onUndo,
  onDismiss,
  bottom,
}: {
  deletedLine?: Line | null;
  deletedLines?: Line[];
  onUndo: (line: Line) => void;
  onDismiss: () => void;
  bottom?: boolean;
}) {
  const { t, user } = useCity();
  const activeLine =
    deletedLines && deletedLines.length > 0 ? deletedLines[deletedLines.length - 1] : (deletedLine ?? null);
  const queueSize = deletedLines ? deletedLines.length : activeLine ? 1 : 0;

  useEffect(() => {
    if (!activeLine) return;
    const timer = window.setTimeout(onDismiss, 6000);
    return () => window.clearTimeout(timer);
  }, [activeLine, queueSize, onDismiss]);

  if (!activeLine) return null;
  const label = meaningOf(activeLine, user);

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: bottom ? '8px 22px calc(10px + env(safe-area-inset-bottom))' : '8px 22px',
        borderTop: '1.5px solid var(--ink)',
        background: 'var(--paper)',
      }}
    >
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {t('lineRemoved')}
        {label ? ` · ${label}` : ''}
        {queueSize > 1 ? ` (${queueSize})` : ''}
      </span>
      <button
        type="button"
        className="link"
        style={{ flex: 'none', fontWeight: 600, minHeight: 48, minWidth: 48 }}
        onClick={() => onUndo(activeLine)}
      >
        {t('undo')}
      </button>
    </div>
  );
}

/* ---- said once to screen readers ---- */

const ANNOUNCE = 'sartha:announce';
export function announce(text: string, lang?: string) {
  window.dispatchEvent(new CustomEvent(ANNOUNCE, { detail: { text, lang } }));
}

export function LiveRegion() {
  const [said, setSaid] = useState<{ text: string; lang?: string }>({ text: '' });
  useEffect(() => {
    let timer = 0;
    const hear = (e: Event) => {
      const detail = (e as CustomEvent<{ text: string; lang?: string }>).detail;
      setSaid({ text: '' });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setSaid(detail), 40);
    };
    window.addEventListener(ANNOUNCE, hear);
    return () => {
      window.removeEventListener(ANNOUNCE, hear);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div className="sr" aria-live="polite" lang={said.lang}>
      {said.text}
    </div>
  );
}
