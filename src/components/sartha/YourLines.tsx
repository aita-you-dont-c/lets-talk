'use client';

import { useCallback, useState } from 'react';
import type { Diary, Line } from '@/types';
import { lineSkillStatus, saidOnceWaiting } from '@/lib/learn';
import { backTo } from '@/lib/router';
import { effectivePersonIds, lineKey, meaningOf, soundOf, undoDeleteLine } from '@/lib/storage/sartha';
import { updateDiary } from '@/lib/store';
import { everyLine, nameOf, personLabel, theyInSentence, theyOf, yourLanguage } from '@/lib/view';
import { useCity } from './app-context';
import { announce, BackButton, DeletedLineUndoBar, LineManageSheet, LineRow, useLayer } from './ui';

/** Nothing real yet: never heard or said in a real chat, and no real try. Practice alone gets a quiet mark. */
function onlyPractice(diary: Diary, line: Line): boolean {
  if (line.heardAt || line.heardPersonIds?.length) return false;
  const keys = new Set([lineKey(line.nativeScript), ...(line.aliases ?? [])]);
  const tries = (diary.tries ?? []).filter((tr) => tr.lineId === line.id || keys.has(tr.lineKey));
  if (tries.some((tr) => tr.where === 'real')) return false;
  return tries.length > 0 || Boolean(line.keptAt);
}

/** Every line kept in this city, newest first. */
export function YourLines() {
  const { diary, user, t, city, languageCode } = useCity();
  const [find, setFind] = useState('');
  const [deletedLine, setDeletedLine] = useState<Line | null>(null);
  const lineSheet = useLayer<Line>();

  const clearDeleted = useCallback(() => setDeletedLine(null), []);
  const handleUndo = useCallback(
    (line: Line) => {
      updateDiary(diary.id, (d) => undoDeleteLine(d, line.id));
      setDeletedLine(null);
      announce(meaningOf(line, user));
    },
    [diary.id, user]
  );

  const title = yourLanguage(languageCode, user);
  const people = new Map((diary.people ?? []).map((p) => [p.id, p]));
  const resolvePerson = (line: Line) => {
    const ids = effectivePersonIds(line);
    for (const id of ids) {
      const p = people.get(id);
      if (p && !p.forgottenAt) return p;
    }
    return diary.people?.find((p) => ids.includes(p.id));
  };
  const all = everyLine(diary).filter((l) => Boolean(resolvePerson(l)));
  const wanted = find.trim().toLowerCase();
  const has = (...texts: string[]) => texts.join(' ').toLowerCase().includes(wanted);
  const inWords = all.filter((l) =>
    has(soundOf(l, languageCode, user), meaningOf(l, user), l.nativeScript, l.situation ?? '')
  );
  // The words themselves first, then everything said with someone of that name.
  const shown = [
    ...inWords,
    ...all.filter((l) => {
      const p = resolvePerson(l);
      return Boolean(p) && !inWords.includes(l) && has(nameOf(p!, user), personLabel(p!, user));
    }),
  ];

  const sheetPerson = lineSheet.value ? resolvePerson(lineSheet.value) : undefined;

  return (
    <section className="screen" id="lines">
      <div className="top">
        <BackButton to="/">{city}</BackButton>
      </div>
      <div className="scroll">
        <h1 className="pt" style={{ marginBottom: 14 }}>
          {title}
        </h1>
        {all.length > 0 && (
          <input
            className="field"
            type="search"
            aria-label={t('find')}
            placeholder={t('find')}
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        )}
        <div style={{ marginTop: 14 }}>
          {shown.map((line) => {
            const person = resolvePerson(line)!;
            const pLabel = personLabel(person, user);
            const theySent = theyInSentence(person, user);
            const they = theyOf(person, user);
            const sameRole =
              theySent.toLowerCase() === pLabel.toLowerCase() ||
              they.toLowerCase() === pLabel.toLowerCase() ||
              person.kind === 'other';
            const how = person.forgottenAt
              ? undefined
              : line.who === 'you'
                ? pLabel
                : sameRole
                  ? t('theySaidThis', pLabel)
                  : `${t('theySaidThis', theySent)} · ${pLabel}`;
            // Said alone once and waiting for another day reads as progress, not as "to practise".
            const said = saidOnceWaiting(lineSkillStatus(diary, line, line.who === 'you' ? 'say' : 'catch'))
              ? t('lineSaidOnce')
              : '';
            // "from practice" only says nothing real has happened yet; it is never a failure mark.
            const mark = onlyPractice(diary, line) ? t('practiceMark') : '';
            const shownHow = [how, said, mark].filter(Boolean).join(' · ') || undefined;
            return (
              <LineRow
                key={line.id}
                line={line}
                person={person}
                how={shownHow}
                plain
                onMore={(l) => lineSheet.open(l)}
              />
            );
          })}
          {shown.length === 0 &&
            (all.length ? (
              <p className="soft" role="status">
                {t('noFind')}
              </p>
            ) : (
              <>
                <p className="msg soft" role="status">
                  {t('noWords')}
                </p>
                <button type="button" className="link" onClick={() => backTo('/')}>
                  {t('backToCity', city)}
                </button>
              </>
            ))}
        </div>
      </div>

      <DeletedLineUndoBar deletedLine={deletedLine} onUndo={handleUndo} onDismiss={clearDeleted} bottom />

      {lineSheet.value && sheetPerson && (
        <LineManageSheet
          line={lineSheet.value}
          person={sheetPerson}
          onClose={lineSheet.close}
          onDeleted={(line) => setDeletedLine(line)}
        />
      )}
    </section>
  );
}
