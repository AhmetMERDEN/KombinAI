import { buildCandidates } from './buildCandidates';
import { byCompatibility, exhaustiveTop3, recall, summarize } from './fixtures/exhaustive';
import { cases, large } from './fixtures/outfitCases';
import { previousShortlists } from './fixtures/previousShortlists';
import { outfitKey } from './personalization';

export function compareShortlists() {
  const rows = cases.map(({ name, garments, anchorId }) => {
    const saved = previousShortlists.rows.find(row => row.name === name);
    if (!saved) throw new Error(`Eski liste eksik: ${name}`);
    const byId = new Map(garments.map(item => [item.id, item]));
    const key = (ids: string[]) => outfitKey(ids.map(id => byId.get(id)!));
    // #81 ile aynı koşullar: bağlam, mevsim ve kişisel sinyal yok.
    const reference = exhaustiveTop3(garments, anchorId, byCompatibility).top.map(outfitKey);
    const previous = saved.shortlist.split(' ').filter(Boolean).map(row => key(row.split('+')));
    const current = buildCandidates(garments, anchorId).candidates.map(row => key(row.garmentIds));
    return { name, reference, previous: recall(reference, previous), current: recall(reference, current) };
  });
  return {
    rows,
    previous: summarize(rows.map(row => row.previous)),
    current: summarize(rows.map(row => row.current)),
  };
}

export function measureCandidates(now = () => performance.now()) {
  function measureOnce() {
    const start = now();
    const { candidates } = buildCandidates(large);
    const elapsed = now() - start;
    if (candidates.length !== 24) throw new Error('Büyük dolapta 24 aday bekleniyor.');
    return elapsed;
  }
  for (let i = 0; i < 5; i++) measureOnce();
  const samples = Array.from({ length: 30 }, measureOnce);
  return { samples, p95: [...samples].sort((a, b) => a - b)[28] };
}

export function blindPair<const T>(index: number, previous: T, current: T) {
  return index % 2 === 0 ? { A: previous, B: current } : { A: current, B: previous };
}

export function summarizeVotes(votes: readonly ('A' | 'B' | 'tie')[]) {
  const totals = { participants: votes.length, previous: 0, current: 0, ties: 0 };
  votes.forEach((vote, index) => {
    const methods = blindPair(index, 'previous', 'current');
    totals[vote === 'tie' ? 'ties' : methods[vote]]++;
  });
  return totals;
}
