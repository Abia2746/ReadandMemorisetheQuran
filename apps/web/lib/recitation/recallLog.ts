import type { SessionSummary } from "./engine";

const KEY = "almuallim:recall-log:v1";
const DAY = 86_400_000;

export type RecallAttempt = {
  surah: number;
  from: number;
  to: number;
  at: string;
  fromMemory: boolean;
  total: number;
  independent: number;
  assisted: number;
  mistakes: number;
  unrecited: number;
};

export type PassageSchedule = {
  key: string;
  surah: number;
  from: number;
  to: number;
  interval: number;
  ease: number;
  due: string;
  lastIndependentRate: number;
};

type Store = { attempts: RecallAttempt[]; schedule: Record<string, PassageSchedule> };

function read(): Store {
  if (typeof window === "undefined") return { attempts: [], schedule: {} };
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { attempts: Array.isArray(data.attempts) ? data.attempts : [], schedule: data.schedule ?? {} };
  } catch {
    return { attempts: [], schedule: {} };
  }
}

function write(store: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ attempts: store.attempts.slice(-400), schedule: store.schedule }));
  } catch {}
}

export const passageKey = (surah: number, from: number, to: number) => `${surah}:${from}-${to}`;

/**
 * Records one attempt and reschedules the passage. Only independent, unassisted recall
 * from memory moves the passage forward; assisted or reading attempts keep it close.
 */
export function recordAttempt(surah: number, from: number, to: number, fromMemory: boolean, s: SessionSummary) {
  const store = read();
  const attempt: RecallAttempt = {
    surah, from, to, at: new Date().toISOString(), fromMemory,
    total: s.total, independent: s.independentCorrect, assisted: s.assisted,
    mistakes: s.incorrect + s.skipped, unrecited: s.unrecited,
  };
  store.attempts.push(attempt);

  const key = passageKey(surah, from, to);
  const prev = store.schedule[key] ?? { key, surah, from, to, interval: 0, ease: 2.5, due: "", lastIndependentRate: 0 };
  const rate = s.total ? s.independentCorrect / s.total : 0;
  let { interval, ease } = prev;
  if (!fromMemory) {
    interval = Math.min(interval || 1, 1);
  } else if (rate >= 0.95) {
    interval = interval === 0 ? 1 : interval === 1 ? 3 : Math.round(interval * ease);
    ease = Math.min(3, ease + 0.1);
  } else if (rate >= 0.8) {
    interval = Math.max(1, Math.round((interval || 1) * 1.2));
    ease = Math.max(1.3, ease - 0.05);
  } else {
    interval = 1;
    ease = Math.max(1.3, ease - 0.2);
  }
  store.schedule[key] = {
    ...prev, interval, ease, lastIndependentRate: rate,
    due: new Date(Date.now() + interval * DAY).toISOString().slice(0, 10),
  };
  write(store);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("almuallim:recall-updated"));
  return { attempt, schedule: store.schedule[key] };
}

export function attemptsFor(surah: number, from: number, to: number) {
  return read().attempts.filter(a => a.surah === surah && a.from === from && a.to === to);
}

export function duePassages(today = new Date().toISOString().slice(0, 10)) {
  return Object.values(read().schedule).filter(p => p.due <= today).sort((a, b) => a.due.localeCompare(b.due));
}
