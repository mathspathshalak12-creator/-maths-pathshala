// The start is assigned by Firestore. The exam window caps late joiners.
export function deadlineFor(start, schedule) {
  const minutes = schedule?.durationMinutes;
  const end = schedule?.endsAt?.toMillis?.() ?? Infinity;
  if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(start) || !(end > start)) return NaN;
  return Math.min(start + minutes * 60000, end);
}

// Use the site's HTTP clock as an estimate, never as an authorization check.
// No student identifiers, exam data or extra Firestore writes are needed.
export function createExamClock(source = import.meta.url, monotonic = () => performance.now()) {
  let offset, pending, last = -Infinity;
  function now() {
    return offset === undefined ? Date.now() : monotonic() + offset;
  }
  async function sample() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const start = monotonic();
    try {
      const url = new URL(source);
      url.searchParams.set('clock', String(Date.now()));
      const response = await fetch(url, {method:'HEAD',cache:'no-store',signal:controller.signal,referrerPolicy:'no-referrer'});
      const finish = monotonic();
      const date = Date.parse(response.headers.get('date'));
      const age = Number(response.headers.get('age') || 0);
      if (!response.ok || !Number.isFinite(date) || age < 0 || !Number.isFinite(age) || finish-start > 3000) return false;
      offset = date + age*1000 - (start+finish)/2;
      last = finish;
      return true;
    } catch { return false; }
    finally { clearTimeout(timeout); }
  }
  function sync(force = false) {
    if (pending) return pending;
    if (!force && monotonic()-last < 60000) return Promise.resolve(true);
    pending = sample().finally(() => { pending = undefined; });
    return pending;
  }
  return {now, sync, calibrated: () => offset !== undefined};
}
