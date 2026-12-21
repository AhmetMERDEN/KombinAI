import { act, fireEvent, render, screen } from '@testing-library/react-native';

import App from '../App';

const email = 'test@example.com';
const request = jest.fn();
const originalFetch = globalThis.fetch;
jest.mock('../supabaseConfig', () => ({ url: 'https://example.com', key: 'test-key' }));

beforeEach(() => {
  globalThis.fetch = request.mockReset();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function response(body = {}, status = 200) {
  return { ok: status === 200, status, json: async () => body };
}

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const enter = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);

async function start() {
  await render(<App />);
  expect(screen.queryByText('Dolabım')).toBeNull();
  await enter('E-posta adresi', ' Test@example.com ');
  await press('Kod gönder');
}

test('geçersiz adresi göndermeden düzeltme ister', async () => {
  await render(<App />);
  await enter('E-posta adresi', 'test@');
  await press('Kod gönder');
  expect(screen.getByText(/Geçerli bir e-posta/)).toBeOnTheScreen();
  expect(request).not.toHaveBeenCalled();
});

test('yanlış veya süresi dolmuş koddan sonra yeni kodla dolabı açar', async () => {
  request.mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response({ error_code: 'otp_expired' }, 403))
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response({ user: { id: 'abc' }, access_token: 'test', expires_in: 3600 }));
  await start();
  expect(request).toHaveBeenCalledWith('https://example.com/auth/v1/otp',
    expect.objectContaining({ body: JSON.stringify({ email, create_user: true }) }));
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  expect(screen.getByText(/geçersiz veya süresi dolmuş/)).toBeOnTheScreen();
  expect(screen.queryByText('Dolabım')).toBeNull();
  await press('Yeni kod iste');
  expect(screen.getByLabelText('Doğrulama kodu')).toHaveDisplayValue('');
  await enter('Doğrulama kodu', '012345');
  await press('Doğrula');
  expect(request).toHaveBeenLastCalledWith('https://example.com/auth/v1/verify',
    expect.objectContaining({ body: JSON.stringify({ email, type: 'email', token: '012345' }) }));
  expect(screen.getByText('Dolabım')).toBeOnTheScreen();
});

test('istek sürerken ikinci gönderimi engeller', async () => {
  let finish!: () => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(response()); }));
  await start();
  const button = screen.getByRole('button');
  expect(button).toBeDisabled();
  await fireEvent.press(button);
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(screen.getByLabelText('Doğrulama kodu')).toBeOnTheScreen();
});

test('oturum içermeyen yanıt dolabı açmaz, adres değiştirilebilir', async () => {
  request.mockResolvedValue(response());
  await start();
  await enter('Doğrulama kodu', '123456');
  await press('Doğrula');
  expect(screen.queryByText('Dolabım')).toBeNull();
  await press('E-postayı değiştir');
  expect(screen.getByLabelText('E-posta adresi')).toHaveDisplayValue(email);
});
