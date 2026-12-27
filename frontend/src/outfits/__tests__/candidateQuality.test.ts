import { compareShortlists, measureCandidates, summarizeVotes, blindPair } from '../benchmark';
import { previousShortlists } from '../fixtures/previousShortlists';
import { buildCandidates } from '../buildCandidates';
import { large } from '../fixtures/outfitCases';

test('sabit renk adlarını her varyantta yeniden dönüştürmez', () => {
  const lowerCase = jest.spyOn(String.prototype, 'toLocaleLowerCase');
  try {
    buildCandidates(large);
    expect(lowerCase.mock.calls.length).toBeLessThanOrEqual(large.length);
  } finally {
    lowerCase.mockRestore();
  }
});

test('aynı referansta en az 20 geçerli dolabın ortalaması %95 veya üstüdür', () => {
  const { rows, previous, current } = compareShortlists();
  expect(rows.length - current.empty).toBeGreaterThanOrEqual(20);
  expect(current.empty).toBe(3);
  expect(current.mean).toBeGreaterThanOrEqual(0.95);
  expect(previous.mean).toBeCloseTo(previousShortlists.mean);
  for (const row of rows) {
    const saved = previousShortlists.rows.find(item => item.name === row.name)!;
    expect(row.reference).toEqual(saved.reference);
    expect(row.previous).toBe(saved.recall);
  }
  if (process.env.REPORT_QUALITY) console.log(JSON.stringify({ rows, previous, current }));
});

test('ısınma hariç 30 üretimin artan sırada 29. süresini alır', () => {
  let tick = 0;
  const clock = () => {
    const sample = Math.floor(tick / 2);
    return 100 * sample + (tick++ % 2) * (35 - sample);
  };
  const { samples, p95 } = measureCandidates(clock);
  expect(samples).toHaveLength(30);
  expect(samples[0]).toBe(30);
  expect(p95).toBe(29);
});

test('kör gösterim sırasını dengeler ve her katılımcının tek oyunu çözer', () => {
  expect(blindPair(0, 'x', 'y')).toEqual({ A: 'x', B: 'y' });
  expect(blindPair(1, 'x', 'y')).toEqual({ A: 'y', B: 'x' });
  expect(summarizeVotes(['A', 'A', 'B', 'tie'])).toEqual({
    participants: 4, previous: 1, current: 2, ties: 1,
  });
  expect(summarizeVotes([])).toEqual({ participants: 0, previous: 0, current: 0, ties: 0 });
});
