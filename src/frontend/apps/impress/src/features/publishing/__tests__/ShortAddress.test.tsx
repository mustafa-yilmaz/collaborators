import { render, waitFor } from '@testing-library/react';
import fetchMock from 'fetch-mock';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { DocLayout } from '@/pages/page/[id]';
import { AppWrapper } from '@/tests/utils';

const API = 'http://test.jest/api/v1.0';
const PAGE_ID = '8f1c6f4e-2b7a-4c1d-9e3f-0a1b2c3d4e5f';

const replace = vi.fn();
let asPath = '/page/team-handbook/';

vi.mock('next/router', async () => ({
  ...(await vi.importActual('next/router')),
  useRouter: () => ({
    query: { id: 'team-handbook' },
    asPath,
    pathname: '/page/[id]',
    replace,
    push: vi.fn(),
  }),
}));

describe('Short address of a page', () => {
  beforeEach(() => {
    replace.mockReset();
    fetchMock.hardReset();
    fetchMock.mockGlobal();
  });

  test('leads to the page, keeping the #anchor', async () => {
    asPath = '/page/team-handbook/#contact';
    fetchMock.get(`${API}/page-addresses/team-handbook/`, { id: PAGE_ID });

    render(<DocLayout />, { wrapper: AppWrapper });

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/page/${PAGE_ID}/#contact`),
    );
  });

  test('an unknown address shows the 404 page', async () => {
    asPath = '/page/team-handbook';
    fetchMock.get(`${API}/page-addresses/team-handbook/`, 404);

    render(<DocLayout />, { wrapper: AppWrapper });

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/404'));
  });
});
