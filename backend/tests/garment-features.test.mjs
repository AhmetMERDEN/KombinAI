import assert from 'node:assert/strict';
import test from 'node:test';
import * as domain from '../supabase/functions/_shared/domain.ts';

const labels = { name: 'Kazak', category: 'top', color: 'Mavi', subtype: 'Kazak' };

test('eski etiketler ve isteğe bağlı özellikler aynı sözleşmeyi kullanır', () => {
  assert.ok(domain.isAnalysisOutput(labels));
  assert.ok(domain.isAnalysisOutput({ ...labels, features: {
    fabricLook: 'knit', texture: 'textured', pattern: 'solid', fit: 'loose',
    seasons: ['winter', 'fall'], style: 'sport',
  } }));
  assert.equal(domain.colorCode('Mavi'), 'blue');
  assert.equal(domain.subtypeCode('Kazak'), 'sweater');
  assert.equal(domain.subtypeCode('sweater'), 'sweater');
  assert.equal(domain.colorCode('Petrol mavisi'), 'Petrol mavisi');
});

test('uyumsuz kalıp, bilinmeyen alan, hatalı kod ve tekrarlı mevsim reddedilir', () => {
  for (const features of [null, [], { fit: ['slim'] }, { texture: 'constructor' }, { pattern: null },
    { seasons: 'winter' }, { seasons: ['winter', 'winter'] }, { seasons: ['snow'] }, { extra: true }]) {
    assert.equal(domain.isAnalysisOutput({ ...labels, features }), false);
  }
  assert.equal(domain.isAnalysisOutput({ ...labels, category: 'footwear', subtype: null,
    features: { fit: 'regular' } }), false);
});
