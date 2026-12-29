/** A session is { title, startedAt, endedAt } in milliseconds, with a null endedAt while it is open. */
export const openSession = (sessions) => sessions.find(({ endedAt }) => endedAt === null);

export const endOpenSession = (sessions, now) =>
  sessions.map((session) => (session.endedAt === null ? { ...session, endedAt: now } : session));

export const startSession = (sessions, title, now) =>
  openSession(sessions)?.title === title
    ? sessions
    : [...endOpenSession(sessions, now), { title, startedAt: now, endedAt: null }];

/** Adds up whole seconds per Activity first, so the numbers on screen always add up to the online time. */
export function summarizeSessions(sessions, pageOpenedAt, now) {
  const millisecondsByTitle = {};
  for (const { title, startedAt, endedAt } of sessions) {
    millisecondsByTitle[title] = (millisecondsByTitle[title] ?? 0) + (endedAt ?? now) - startedAt;
  }
  const secondsByTitle = Object.fromEntries(
    Object.entries(millisecondsByTitle).map(([title, milliseconds]) => [title, Math.floor(milliseconds / 1000)]),
  );
  const activitySeconds = Object.values(secondsByTitle).reduce((total, seconds) => total + seconds, 0);
  const onlineSeconds = Math.floor((now - pageOpenedAt) / 1000);
  return { secondsByTitle, activitySeconds, onlineSeconds, idlingSeconds: onlineSeconds - activitySeconds };
}
