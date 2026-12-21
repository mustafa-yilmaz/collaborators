import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as Y from 'yjs';

import JoinPage from '@/pages/join-page';
import { AppWrapper } from '@/tests/utils';

const API = 'http://test.jest/api/v1.0';

const replace = vi.hoisted(() => vi.fn());

vi.mock('next/router', async () => ({
  ...(await vi.importActual('next/router')),
  useRouter: () => ({
    pathname: '/join-page',
    query: { page: 'p-1' },
    replace,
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
    fetchMock.get(`${API}/documents/p-1/visible-content/?audience=public`, 404);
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

  test('signed in and already a member: straight to the page', async () => {
    fetchMock.get(`${API}/users/me/`, {
      id: 'u-1',
      email: 'me@example.com',
      full_name: 'Me',
      registration_status: 'approved',
    });
    fetchMock.get(`${API}/documents/p-1/public-join/`, page('member'));

    render(<JoinPage />, { wrapper: AppWrapper });

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/page/p-1/'));
  });

  test('a page that is not public can not be joined', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    fetchMock.get(`${API}/documents/p-1/public-join/`, 404);

    render(<JoinPage />, { wrapper: AppWrapper });

    expect(
      await screen.findByText(/This page can’t be joined from here/),
    ).toBeInTheDocument();
  });

  test('shows the picture of the page, bigger than its icon', async () => {
    const ydoc = new Y.Doc();
    const group = new Y.XmlElement('blockGroup');
    ydoc.getXmlFragment('document-store').insert(0, [group]);
    const container = new Y.XmlElement('blockContainer');
    const image = new Y.XmlElement('image');
    image.setAttribute('url', 'https://example.org/cover.png');
    container.insert(0, [image]);
    group.insert(0, [container]);
    fetchMock.removeRoutes();
    fetchMock.get(`${API}/config/`, {});
    fetchMock.get(`${API}/users/me/`, 401);
    fetchMock.get(`${API}/documents/p-1/public-join/`, page(null));
    fetchMock.get(`${API}/documents/p-1/visible-content/?audience=public`, {
      content: Buffer.from(Y.encodeStateAsUpdate(ydoc)).toString('base64'),
    });

    render(<JoinPage />, { wrapper: AppWrapper });

    expect(await screen.findByTestId('join-page-picture')).toHaveAttribute(
      'src',
      'https://example.org/cover.png',
    );
  });
});
