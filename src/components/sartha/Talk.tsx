'use client';

import { useEffect, useRef, useState } from 'react';
import type { Line, Person } from '@/types';
import { LOCAL } from '@/lib/content/local';
import type { StringKey } from '@/lib/i18n/strings';
import { cameFrom, replace } from '@/lib/router';
import { lastSign, type SignLine } from '@/lib/last-sign';
import { biKey, meaningOf, soundOf } from '@/lib/storage/sartha';
import { nameOf, theyOf, yourLines } from '@/lib/view';
import { useCity } from './app-context';
import { Scene, type CurlState } from './Scene';
import { announce, Layer, prefersStill, useLayer } from './ui';
import { useFit } from './useFit';
import { useTalk, type Problem, type Said } from './useTalk';

/** What to do next, when the chat can't go on without it. Then Done steps back to an outline. */
const NEXT_STEP: ReadonlySet<Problem['kind']> = new Set([
  'ask',
  'refused',
  'none',
  'offline',
  'quiet',
  'unheard',
  'both',
  'number',
  'missing_key',
  'failed',
]);

type Open =
  | { kind: 'type' }
  | { kind: 'show' }
  | { kind: 'self' }
  | { kind: 'hold'; native: string; mine: string }
  | { kind: 'number' };

/** Someone is heard, but we don't know who until their words come back. */
const STIRRING = 0.16;

export function Talk({ person, aboutSign }: { person: Person; aboutSign?: boolean }) {
  const { diary, user, t, uiLang, lang, soundLang, languageCode, state } = useCity();
  const [fromHome] = useState(() => /^\/(sign.*)?$/.test(cameFrom() ?? ''));
  const [sign] = useState(() => (aboutSign ? lastSign(diary.id) : []));
  const { view, actions, suggestedLines } = useTalk({
    diary,
    person,
    user,
    loud: state.profile.loud,
    fromHome,
  });
  const { you, them, problem, ambiguous, pinnedLine, selfIntent, hearing, working, slow, verySlow, forced, lastWho } =
    view;
  const layer = useLayer<Open>();
  const opened = useRef(false);
  const { open } = layer;
  useEffect(() => {
    if (sign.length && !opened.current) open({ kind: 'type' });
    opened.current = true;
  }, [open, sign]);
  const [leaving, setLeaving] = useState(false);
  const [answered, setAnswered] = useState(''); // the turn they've already tapped an answer to
  /** The learner chose to type, so the full screen comes back even with the mic off. */
  const [choseTyping, setChoseTyping] = useState(() => sign.length > 0);
  const screen = useRef<HTMLElement>(null);
  const local = LOCAL[languageCode];
  useFit(screen, [view, user, state.profile.loud]);

  // Say what arrived, once, to a screen reader.
  const heard = them && !them.carrying ? them.turnId : '';
  useEffect(() => {
    if (heard && them) announce(t('theySaid') + (them.unsure?.join(' / ') ?? them.meaning));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heard]);
  useEffect(() => {
    if (problem) announce(screen.current?.querySelector('.problem')?.textContent ?? '');
  }, [problem]);
  useEffect(() => {
    if (ambiguous) announce(`${t('whoSaidThat')} ${ambiguous.transcript}`);
  }, [ambiguous, t]);

  const done = () => {
    actions.finish();
    setLeaving(true); // their half turns round: they've gone, this is yours now
    setTimeout(() => replace('/just'), prefersStill() ? 0 : 620);
  };
  const holdUp = () => {
    const last = you?.native ? you : null;
    if (last?.lineId) actions.markShownLines([last.lineId]);
    layer.open(last ? { kind: 'hold', native: last.native, mine: last.meaning } : { kind: 'show' });
  };

  const curl = (who: 'you' | 'them'): CurlState => {
    const said = who === 'you' ? you : them;
    if (said?.carrying) return { open: 1 };
    if (forced) return forced === who ? { open: 1, speaking: hearing } : { open: 0 };
    if (hearing) return { open: STIRRING, speaking: true };
    const someoneCarrying = you?.carrying || them?.carrying;
    return { open: working && !someoneCarrying ? STIRRING : 0 };
  };

  const across = you?.native ? you : null;
  const reached = them && !them.carrying ? them : null;
  const first = !them && (!you || (view.introduced && !you.native));
  const nextStep = Boolean(ambiguous || (problem && NEXT_STEP.has(problem.kind)));
  const ended = problem?.kind === 'limit' || problem?.kind === 'quiet' || problem?.kind === 'missing_key';
  const comingToYou = slow && !you?.carrying;
  const comingToThem = slow && Boolean(you?.carrying);
  // Mic refused or missing: only the message, Type instead and Try again, until it works or they type.
  const micBlocked = (problem?.kind === 'refused' || problem?.kind === 'none') && !choseTyping && !across && !them;
  const openTyping = () => {
    setChoseTyping(true);
    layer.open({ kind: 'type' });
  };
  const tapping = view.micOff && across && across.turnId !== answered && !ended && !leaving;
  const reply = (native: string, meaning: string) => {
    if (across) setAnswered(across.turnId);
    actions.reply(native, meaning);
  };

  return (
    <section className="screen" id="talk" ref={screen}>
      <h1 className="sr">{t('talk')}</h1>
      <div className={`side them ${leaving ? '' : 'across'}`} id="themSide" lang={lang}>
        {comingToThem && <div className="gloss">{local.wait}</div>}
        {micBlocked ? null : across && problem?.kind !== 'limit' && problem?.kind !== 'missing_key' ? (
          <div className="big">{across.native}</div>
        ) : problem?.kind === 'limit' ? (
          <div className="big">{problem.scope === 'session' ? local.wait : local.bye}</div>
        ) : (
          <>
            <div className="big">{local.translates}</div>
            <div className="gloss">{local.speak}</div>
            <p className="safe">{local.safe}</p>
          </>
        )}
        {tapping && (
          <div className="reply three">
            <button type="button" onClick={() => reply(local.yes, t('yes'))}>
              {local.yes}
            </button>
            <button type="button" onClick={() => reply(local.no, t('no'))}>
              {local.no}
            </button>
            <button type="button" onClick={() => layer.open({ kind: 'number' })}>
              {local.number}
            </button>
          </div>
        )}
        {!micBlocked && <div className="own">{them?.native}</div>}
      </div>

      <div className="scene">
        <Scene you={curl('you')} them={curl('them')} yourScript={uiLang} theirScript={lang} />
        <button
          type="button"
          id="tThem"
          aria-label={t('theyreSpeaking')}
          aria-pressed={forced === 'them'}
          onClick={() => actions.tapCurl('them')}
        />
        <button
          type="button"
          id="tYou"
          aria-label={t('imSpeaking')}
          aria-pressed={forced === 'you'}
          onClick={() => actions.tapCurl('you')}
        />
      </div>

      <div className="side" id="youSide">
        {!micBlocked && (problem?.kind === 'ask' || (first && !problem && !ambiguous && !comingToYou)) && (
          <p className="soft with">{nameOf(person, user)}</p>
        )}

        {pinnedLine && !problem && !ambiguous && (
          <div className="gloss" lang={soundLang}>
            <span>{t('illSay', soundOf(pinnedLine, languageCode, user))}</span>{' '}
            <button type="button" className="link" onClick={actions.clearPin}>
              {t('cancel')}
            </button>
          </div>
        )}
        {!pinnedLine && selfIntent && !problem && !ambiguous && (
          <div className="gloss">
            <span>{t('illSayIt')}</span>{' '}
            <button type="button" className="link" onClick={actions.clearPin}>
              {t('cancel')}
            </button>
          </div>
        )}

        {ambiguous ? (
          <div className="problem">
            <div className="big" style={{ fontSize: 'calc(32px*var(--k))' }}>
              {t('whoSaidThat')}
            </div>
            <div className="gloss">{ambiguous.transcript}</div>
            <div className="reply">
              <button type="button" onClick={() => actions.resolveAmbiguous('you')}>
                {t('you')}
              </button>
              <button type="button" onClick={() => actions.resolveAmbiguous('them')}>
                {theyOf(person, user)}
              </button>
            </div>
          </div>
        ) : problem ? (
          <ProblemText
            problem={problem}
            unsent={Boolean(you && !you.native)}
            onType={openTyping}
            onShow={() => layer.open({ kind: 'show' })}
            actions={actions}
          />
        ) : reached ? (
          <>
            {comingToYou && <div className="gloss">{t('coming')}</div>}
            <Reading said={reached} lang={lang} soundLang={soundLang} />
            {reached.unsure ? (
              <Fix label={t('askAgain')} onFix={() => actions.askAgain(t('sorry'))} />
            ) : reached.maybeYou ? (
              <>
                <Fix label={t('wasMe')} onFix={actions.wasMe} />
                {reached.meaning.trim() && (
                  <button type="button" className="link" id="hearThemAgain" onClick={actions.hearThemAgain}>
                    {t('playAgain')}
                  </button>
                )}
              </>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 14px' }}>
                {reached.meaning.trim() && (
                  <button type="button" className="link" id="hearThemAgain" onClick={actions.hearThemAgain}>
                    {t('playAgain')}
                  </button>
                )}
                {lastWho === 'them' && (
                  <button type="button" className="link" onClick={actions.swapLatest}>
                    {t('swapSpeaker')}
                  </button>
                )}
              </div>
            )}
          </>
        ) : first ? (
          comingToYou ? (
            <div className="gloss">{t('coming')}</div>
          ) : (
            <>
              <div className="big">{t('start1')}</div>
              <div className="gloss">{t('start2')}</div>
              <p className="safe">{t('start3')}</p>
              {!view.introduced && !view.micOff && (
                <Fix label={t('explain')} onFix={() => actions.introduce(t('hello'))} />
              )}
            </>
          )
        ) : (
          (comingToYou || tapping) && <div className="gloss">{t(comingToYou ? 'coming' : 'theyTap')}</div>
        )}

        {verySlow && working && !problem && (
          <button type="button" className="link" onClick={() => layer.open({ kind: 'type' })}>
            {t('stillWorking')}
          </button>
        )}

        {!problem &&
          !ambiguous &&
          !working &&
          !pinnedLine &&
          !selfIntent &&
          (suggestedLines.length > 0 || (lastWho === 'you' && you && !you.carrying)) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 14px' }}>
              {suggestedLines.length > 0 && (
                <button type="button" className="link" onClick={() => layer.open({ kind: 'self' })}>
                  {t('illSayIt')}
                </button>
              )}
              {lastWho === 'you' && you && !you.carrying && (
                <button type="button" className="link" onClick={actions.swapLatest}>
                  {t('swapSpeaker')}
                </button>
              )}
            </div>
          )}

        <div className="own">
          {you && (
            <>
              <span>{t('youColon')}</span>
              {you.self ? (
                <span lang={soundLang} className={you.blue ? 'hit' : undefined}>
                  {you.sound || you.native}
                </span>
              ) : (
                <span>{you.own}</span>
              )}
            </>
          )}
          {view.missed && <span className="noSound"> {t('missedSome')}</span>}
          {view.noSound && <span className="noSound"> {t(soundProblem(view.noSound))}</span>}
        </div>
      </div>

      <div className="bar" id="talkBar">
        {!micBlocked && (
          <button type="button" className="btn" onClick={openTyping}>
            {t('type')}
          </button>
        )}
        <button type="button" className="btn" onClick={holdUp}>
          {t('showThem')}
        </button>
        <button type="button" className={`btn ${nextStep ? '' : 'main'}`} onClick={done} disabled={leaving}>
          {t('done')}
        </button>
      </div>

      {(layer.value?.kind === 'type' || layer.value?.kind === 'show' || layer.value?.kind === 'self') && (
        <TalkLineSheet
          key={layer.value.kind}
          sheetMode={layer.value.kind}
          person={person}
          sign={sign}
          suggested={suggestedLines}
          onShownLines={actions.markShownLines}
          onClose={layer.close}
          onSend={(text) => {
            layer.close();
            actions.type(text);
          }}
          onPinLine={(line) => {
            layer.close();
            actions.pinLine(line);
          }}
          onFreeSelf={() => {
            layer.close();
            actions.startSelfSpeak();
          }}
          onLine={(line) => {
            if (layer.value?.kind === 'show') {
              if ('id' in line && typeof line.id === 'string') actions.markShownLines([line.id]);
              return layer.open({ kind: 'hold', native: line.nativeScript, mine: meaningOf(line, user) });
            }
            layer.close();
            actions.useLine(line);
          }}
        />
      )}
      {layer.value?.kind === 'number' && (
        <NumberPad
          label={local.number}
          onClose={layer.close}
          onReply={(digits) => {
            layer.close();
            reply(digits, digits);
          }}
        />
      )}
      {layer.value?.kind === 'hold' && (
        <HoldUp
          native={layer.value.native}
          mine={layer.value.mine}
          onClose={layer.close}
          onLoud={actions.sayAloud}
        />
      )}
    </section>
  );
}

const soundProblem = (reason: string): StringKey =>
  reason === 'offline' ? 'noSoundOffline' : reason === 'limit' ? 'noSoundLimit' : 'noSound';

/** What they said, for you: meaning, sound, script. */
export function Reading({
  said,
  lang,
  soundLang,
}: {
  said: Pick<Said, 'meaning' | 'sound' | 'native' | 'unsure'>;
  lang: string;
  soundLang: string;
}) {
  const { t } = useCity();
  return (
    <>
      <div className="big">
        {said.unsure ? (
          <span className="maybe">{said.unsure.join(t('or'))}?</span>
        ) : (
          said.meaning
        )}
      </div>
      {/* A number they tapped in is the same in all three. */}
      {said.meaning !== said.native && (
        <>
          <div className="gloss" lang={soundLang}>
            {said.sound || '\u00a0'}
          </div>
          <div className="gloss" lang={lang}>
            {said.native}
          </div>
        </>
      )}
    </>
  );
}

function Fix({ label, onFix, main }: { label: string; onFix: () => void; main?: boolean }) {
  return (
    <div className="fix">
      <button type="button" className={`btn ${main ? 'main' : ''}`} onClick={onFix}>
        {label}
      </button>
    </div>
  );
}

function ProblemText({
  problem,
  unsent,
  onType,
  onShow,
  actions,
}: {
  problem: Problem;
  /** Your last words are still waiting to go. */
  unsent: boolean;
  onType: () => void;
  onShow: () => void;
  actions: ReturnType<typeof useTalk>['actions'];
}) {
  const { t } = useCity();
  const text: Record<Problem['kind'], [StringKey, StringKey | null, StringKey, () => void]> = {
    ask: ['micAsk1', 'micAsk2', 'micAllow', actions.startMic],
    refused: ['mic1', 'mic2', 'typeInstead', onType],
    none: ['mic1', 'micNone', 'typeInstead', onType],
    offline: ['off1', unsent ? 'off3' : 'off2', 'showLine', onShow],
    limit: [
      problem.kind === 'limit' && problem.scope === 'session' ? 'limChat' : 'lim1',
      'lim2',
      'showLine',
      onShow,
    ],
    quiet: ['quiet1', 'quiet2', 'listenAgain', actions.startMic],
    unheard: ['notCaught', 'notCaught2', 'typeInstead', onType],
    both: ['both1', 'both2', 'askAgain', () => actions.askAgain(t('sorry'))],
    number: ['numWrong', 'numWrong2', 'typeInstead', onType],
    missing_key: ['missingKey', null, 'showLine', onShow],
    failed: ['notCrossed', 'failed', 'retry', actions.retry],
  };
  const [title, more, button, act] = text[problem.kind];
  return (
    <div className="problem">
      <div className="big" style={{ fontSize: 'calc(34px*var(--k))' }}>
        {t(title)}
      </div>
      {more && <div className="gloss">{t(more)}</div>}
      <Fix label={t(button)} onFix={act} main={NEXT_STEP.has(problem.kind)} />
      {(problem.kind === 'refused' || problem.kind === 'none') && (
        <button type="button" className="link" onClick={actions.startMic}>
          {t('retry')}
        </button>
      )}
    </div>
  );
}

/** With no microphone, they tap in a price or a time. The whole screen, facing them. */
function NumberPad({
  label,
  onClose,
  onReply,
}: {
  label: string;
  onClose: () => void;
  onReply: (digits: string) => void;
}) {
  const { lang, t } = useCity();
  const [digits, setDigits] = useState('');
  return (
    <Layer kind="hold" label={label} onClose={onClose}>
      <div className="pad" lang={lang}>
        <output aria-label={label}>{digits || <span className="soft">{label}</span>}</output>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
          <button type="button" key={n} onClick={() => setDigits((d) => (d + n).slice(0, 6))}>
            {n}
          </button>
        ))}
        <button
          type="button"
          aria-label={digits ? '←' : '×'}
          onClick={() => (digits ? setDigits(digits.slice(0, -1)) : onClose())}
        >
          {digits ? '←' : '×'}
        </button>
        <button type="button" onClick={() => setDigits((d) => (d ? `${d}0`.slice(0, 6) : '0'))}>
          0
        </button>
        <button
          type="button"
          className="btn main"
          aria-label={t('ok')}
          disabled={!digits}
          onClick={() => onReply(String(Number(digits)))}
        >
          ✓
        </button>
      </div>
    </Layer>
  );
}

function TalkLineSheet({
  sheetMode,
  person,
  sign,
  suggested,
  onShownLines,
  onClose,
  onSend,
  onPinLine,
  onFreeSelf,
  onLine,
}: {
  sheetMode: 'type' | 'show' | 'self';
  person: Person;
  sign: SignLine[];
  suggested: Line[];
  onShownLines: (lineIds: string[]) => void;
  onClose: () => void;
  onSend: (text: string) => void;
  onPinLine: (line: Line) => void;
  onFreeSelf: () => void;
  onLine: (line: Line | Pick<Line, 'nativeScript' | 'meaning' | 'sound'>) => void;
}) {
  const { diary, user, t, languageCode, soundLang } = useCity();
  const [text, setText] = useState('');
  const typed = text.trim();
  const typing = sheetMode === 'type';
  const selfMode = sheetMode === 'self';

  const allPersonLines = yourLines(diary, person.id);
  const suggestedIds = new Set(suggested.map((l) => l.id));
  const restLines = typed
    ? allPersonLines.filter((l) =>
        `${meaningOf(l, user)} ${soundOf(l, languageCode, user)}`
          .toLowerCase()
          .includes(typed.toLowerCase())
      )
    : allPersonLines.filter((l) => !suggestedIds.has(l.id));

  useEffect(() => {
    if (!selfMode) return;
    const shown = [...suggested, ...restLines].map((l) => l.id);
    if (shown.length > 0) onShownLines(shown);
  }, [onShownLines, restLines, selfMode, suggested]);

  const label = t(typing ? 'typeAsk' : selfMode ? 'illSayIt' : 'showAsk');
  return (
    <Layer kind="sheet" label={label} onClose={onClose}>
      <div className="top">
        <b style={{ fontWeight: 600 }}>{label}</b>
        <button type="button" className="link" onClick={onClose}>
          {t('close')}
        </button>
      </div>
      {typing && (
        <form
          className="write"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed) onSend(typed);
          }}
        >
          <input
            className="field"
            aria-label={label}
            value={text}
            maxLength={300}
            autoComplete="off"
            enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn main" disabled={!typed}>
            {t('send')}
          </button>
        </form>
      )}
      <div className="scroll">
        {selfMode && (
          <button type="button" className="opt" onClick={onFreeSelf}>
            <b>{t('imSpeaking')}</b>
          </button>
        )}
        {sign.length > 0 && !typed && !selfMode && <p className="hint">{t('fromTheSign')}</p>}
        {!typed &&
          !selfMode &&
          sign.map((item) => (
            <button
              type="button"
              className="opt"
              key={item.nativeScript + item.meaning}
              onClick={() =>
                onLine({
                  nativeScript: item.nativeScript,
                  meaning: { [biKey(user)]: item.meaning },
                  sound: { [biKey(user)]: item.sound },
                })
              }
            >
              <b>{item.meaning}</b>
              <span className="soft" lang={soundLang}>
                {item.sound}
              </span>
            </button>
          ))}
        {!typed && suggested.length > 0 && <p className="hint">{t('likelyLines')}</p>}
        {!typed &&
          suggested.map((line) => (
            <div key={line.id} style={{ borderBottom: '1px solid var(--line)' }}>
              <button
                type="button"
                className="opt"
                style={{ borderBottom: 0 }}
                onClick={() => (selfMode ? onPinLine(line) : onLine(line))}
              >
                <b>{meaningOf(line, user)}</b>
                <span className="soft" lang={soundLang}>
                  {soundOf(line, languageCode, user)}
                </span>
              </button>
              {!selfMode && (
                <button
                  type="button"
                  className="link"
                  style={{ marginTop: -8, fontSize: 16 }}
                  onClick={() => onPinLine(line)}
                >
                  {t('sayThisMyself')}
                </button>
              )}
            </div>
          ))}
        {restLines.length > 0 && (
          <p className="hint">{t(typed ? 'matchingLines' : 'yourLines')}</p>
        )}
        {restLines.map((line) => (
          <div key={line.id} style={{ borderBottom: '1px solid var(--line)' }}>
            <button
              type="button"
              className="opt"
              style={{ borderBottom: 0 }}
              onClick={() => (selfMode ? onPinLine(line) : onLine(line))}
            >
              <b>{meaningOf(line, user)}</b>
              <span className="soft" lang={soundLang}>
                {soundOf(line, languageCode, user)}
              </span>
            </button>
            {!selfMode && (
              <button
                type="button"
                className="link"
                style={{ marginTop: -8, fontSize: 16 }}
                onClick={() => onPinLine(line)}
              >
                {t('sayThisMyself')}
              </button>
            )}
          </div>
        ))}
        {(typed ? !restLines.length : !suggested.length && !restLines.length) && (
          <p className="hint">{t('noLineMatches')}</p>
        )}
      </div>
    </Layer>
  );
}

/** The whole screen, for someone who can't lean over the phone: a driver, a tall counter, a gate. */
function HoldUp({
  native,
  mine,
  onClose,
  onLoud,
}: {
  native: string;
  mine: string;
  onClose: () => void;
  onLoud: (text: string) => void;
}) {
  const { t, lang, user } = useCity();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    const text = el.firstElementChild as HTMLElement;
    for (let size = 68; size >= 28; size -= 4) {
      el.style.fontSize = `${size}px`;
      if (text.offsetHeight <= el.clientHeight - 40 && text.scrollWidth <= el.clientWidth - 48) break;
    }
  }, [native]);
  return (
    <Layer kind="hold" label={t('showThem')} onClose={onClose}>
      <div className="txt" lang={lang} ref={box}>
        <span>{native}</span>
      </div>
      <p className="mine">{mine}</p>
      <div className="bar">
        <button type="button" className="btn" onClick={onClose}>
          {t('back')}
        </button>
        <button type="button" className="btn main" onClick={() => onLoud(native)}>
          {t('sayLoud')}
        </button>
      </div>
    </Layer>
  );
}
