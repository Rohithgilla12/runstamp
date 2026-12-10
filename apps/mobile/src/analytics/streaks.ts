interface Dated { date: string }

const MS_PER_DAY = 86_400_000;

// Calendar day numbers, not local midnights: a DST change makes one local day 23 or 25 hours long.
function dayNumber(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

function toDayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return dayNumber(y, m, d);
}

export function computeStreaks(rows: readonly Dated[], ref: Date = new Date()): {
  current: number; longest: number;
} {
  if (rows.length === 0) return { current: 0, longest: 0 };

  const days = Array.from(new Set(rows.map((r) => toDayNumber(r.date)))).sort((a, b) => a - b);

  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    if (days[i] === days[i - 1] + 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  const today = dayNumber(ref.getFullYear(), ref.getMonth() + 1, ref.getDate());
  const yesterday = today - 1;
  const last = days[days.length - 1];
  let current = 0;
  if (last === today || last === yesterday) {
    current = 1;
    for (let i = days.length - 2; i >= 0; i--) {
      if (days[i] === days[i + 1] - 1) current += 1;
      else break;
    }
  }

  return { current, longest };
}
