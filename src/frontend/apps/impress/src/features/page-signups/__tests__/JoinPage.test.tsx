import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import JoinPage from '@/pages/join-page';
import { AppWrapper } from '@/tests/utils';

const API = 'http://test.jest/api/v1.0';

vi.mock('next/router', async () => ({
  ...(await vi.importActual('next/router')),
  useRouter: () => ({
    pathname: '/join-page',
    query: { page: 'p-1' },
    replace: vi.fn(),
  }),
}));

const page = (status: 'member' | 'pending' | null) => ({
  id: 'p-1',
  title: 'Roadmap',
  kind: 'page',
  has_logo: false,
  status,
});

describe('Join page screen', () => {
  beforeEach(() => {
    fetchMock.hardReset();
    fetchMock.mockGlobal();
    fetchMock.get(`${API}/config/`, {
      COLLABORATORS_SIGNIN_PROVIDERS: ['google', 'microsoft', 'linkedin'],
    });
  });

  test('signed out: the page and the ways to sign up', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    fetchMock.get(`${API}/documents/p-1/public-join/`, page(null));

    render(<JoinPage />, { wrapper: AppWrapper });

    expect(
      await screen.findByRole('heading', { name: 'Roadmap' }),
    ).toBeInTheDocument();
    for (const provider of ['google', 'microsoft', 'linkedin']) {
      expect(screen.getByTestId(`join-page-${provider}`)).toBeInTheDocument();
    }
  });

  test('signed in: one button asks, then it says the request was sent', async () => {
    fetchMock.get(`${API}/users/me/`, {
      id: 'u-1',
      email: 'me@example.com',
      full_name: 'Me',
      registration_status: 'approved',
    });
    fetchMock.get(`${API}/documents/p-1/public-join/`, page(null));
    fetchMock.post(`${API}/documents/p-1/public-join/`, page('pending'));

    render(<JoinPage />, { wrapper: AppWrapper });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Ask to join' }),
    );
    expect(
      await screen.findByTestId('public-join-pending'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('join-page-google')).not.toBeInTheDocument();
  });

  test('a page that is not public can not be joined', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    fetchMock.get(`${API}/documents/p-1/public-join/`, 404);

    render(<JoinPage />, { wrapper: AppWrapper });

    expect(
      await screen.findByText(/This page can’t be joined from here/),
    ).toBeInTheDocument();
  });
});
