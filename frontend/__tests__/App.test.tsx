import { render, screen } from '@testing-library/react-native';

import App from '../App';

test('Türkçe başlangıç ekranını gösterir', async () => {
  await render(<App />);

  expect(screen.getByText('KombinAI')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'Bugün ne giysem?' })).toBeOnTheScreen();
});
