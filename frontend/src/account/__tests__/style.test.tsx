import { act, renderHook } from '@testing-library/react-native';

import type { Garment } from '../../../../backend/supabase/functions/_shared/domain';
import { Account } from '../../../session';
import { recommendOutfits } from '../../outfits/recommendOutfits';
import { useStyle } from '../style';

jest.mock('../../../supabaseConfig', () => ({ url: 'https://example.test', key: 'test' }));
jest.mock('expo-secure-store', () => ({}));

const account = (userId: string) => new Account({ userId, accessToken: userId, expiresAt: Date.now() + 60000 });
const original = globalThis.fetch;
const request = jest.fn();
const response = (value: unknown) => ({ ok: true, json: async () => value });

beforeEach(() => { globalThis.fetch = request.mockReset(); });
afterEach(() => { globalThis.fetch = original; });

test('staleStyle', async () => {
  const first = account('first');
  let finish!: () => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response('sport')); }))
    .mockResolvedValueOnce(response(null));
  const hook = await renderHook(useStyle, { initialProps: first });
  expect(hook.result.current.loading).toBe(true);
  await act(async () => hook.result.current.save('sport'));
  expect(request).toHaveBeenCalledTimes(1);
  first.close();
  await hook.rerender(account('second'));
  await act(async () => finish());
  const afterAccountSwitch = hook.result.current;
  expect(afterAccountSwitch.style).toBeNull();

  const garments: Garment[] = ['hoodie', 'shirt', 'jeans'].map(subtype => ({
    id: subtype, name: subtype, subtype, category: subtype === 'jeans' ? 'bottom' : 'top',
    color: subtype === 'shirt' ? 'blue' : 'black', photoPath: '', updatedAt: 'now',
  }));
  request.mockRejectedValue(new Error('offline'));
  async function winner(style?: 'classic', event: 'occasion' | 'school' = 'occasion') {
    const result = await recommendOutfits(account('second').session, { version: '1', garments },
      undefined, new AbortController().signal, { event, style });
    if (result.status !== 'basic') throw new Error(result.status);
    return result.outfits[0].garments[0].subtype;
  }
  const classicTieWinner = await winner('classic');
  expect(classicTieWinner).toBe('shirt');
  expect(await winner('classic', 'school')).toBe('hoodie');
  expect(await winner()).toBe('hoodie');
});

test('yenileme diğer cihazın stilini okur, hatalı kayıt seçimi korur, kaldırma null gönderir', async () => {
  request.mockResolvedValueOnce(response('simple')).mockResolvedValueOnce(response('classic'))
    .mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
  const { result } = await renderHook(useStyle, { initialProps: account('user') });
  expect(result.current.style).toBe('simple');
  await act(async () => result.current.refresh());
  expect(result.current.style).toBe('classic');
  await act(async () => result.current.save('sport'));
  expect(result.current.style).toBe('classic');
  expect(result.current.error).toBeTruthy();
  await act(async () => result.current.save(null));
  expect(result.current.style).toBeNull();
  expect(request).toHaveBeenLastCalledWith('https://example.test/rest/v1/rpc/set_style',
    expect.objectContaining({ body: '{"value":null}' }));
});
