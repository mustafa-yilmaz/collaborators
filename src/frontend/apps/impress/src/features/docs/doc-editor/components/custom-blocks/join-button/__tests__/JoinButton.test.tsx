import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import fetchMock from 'fetch-mock';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { Doc, LinkReach } from '@/docs/doc-management/types';
import { useDocStore } from '@/features/docs/doc-management/stores/useDocStore';
import { useResponsiveStore } from '@/stores';
import { AppWrapper } from '@/tests/utils';

import { useVisibilityPreviewStore } from '../../../BlockVisibility/useVisibleContentStore';
import { JoinButtonView } from '../JoinButtonBlock';
import { withJoinButtonMapping, withoutJoinButtons } from '../export';

const API = 'http://test.jest/api/v1.0';

vi.mock('next/router', async () => ({
  ...(await vi.importActual('next/router')),
  useRouter: () => ({ pathname: '/page/p-1', query: {}, replace: vi.fn() }),
}));

const setDoc = (reach: LinkReach) =>
  useDocStore.setState({
    currentDoc: { id: 'p-1', computed_link_reach: reach } as Doc,
  });

const view = (editable = false, onChange = vi.fn()) =>
  render(
    <JoinButtonView
      label=""
      alignment="center"
      editable={editable}
      onChange={onChange}
    />,
    { wrapper: AppWrapper },
  );

describe('the join button block', () => {
  beforeEach(() => {
    fetchMock.hardReset();
    fetchMock.mockGlobal();
    fetchMock.get(`${API}/config/`, {});
    useVisibilityPreviewStore.getState().stopPreview();
  });

  test('on the public link, signed out: leads to the join screen', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    setDoc(LinkReach.PUBLIC);

    view();

    const button = await screen.findByTestId('join-button');
    expect(button).toHaveTextContent('Sign up or sign in to join');
    expect(button.closest('a')).toHaveAttribute('href', '/join-page/?page=p-1');
  });

  test('signed in, readers see nothing', async () => {
    fetchMock.get(`${API}/users/me/`, {
      id: 'u-1',
      email: 'me@example.com',
      full_name: 'Me',
      registration_status: 'approved',
    });
    setDoc(LinkReach.PUBLIC);

    view();

    await waitFor(() =>
      expect(fetchMock.callHistory.called(`${API}/users/me/`)).toBe(true),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('join-button')).not.toBeInTheDocument();
  });

  test('a page that is not public shows nothing to readers', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    setDoc(LinkReach.RESTRICTED);

    view();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('join-button')).not.toBeInTheDocument();
  });

  test('a deleted page shows nothing to readers', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    useDocStore.setState({
      currentDoc: {
        id: 'p-1',
        computed_link_reach: LinkReach.PUBLIC,
        deleted_at: '2026-12-01T00:00:00Z',
      } as Doc,
    });

    view();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('join-button')).not.toBeInTheDocument();
  });

  test('while its place is below the screen, it is also pinned', async () => {
    let top = 1200;
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(() => ({ top }) as DOMRect);
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback();
      return 0; // already run
    });
    fetchMock.get(`${API}/users/me/`, 401);
    setDoc(LinkReach.PUBLIC);

    view();

    expect(await screen.findByTestId('join-button-pinned')).toBeInTheDocument();

    // jumping straight past it (End key) unpins it
    top = -400;
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(screen.queryByTestId('join-button-pinned')).not.toBeInTheDocument();

    // and back to the top pins it again
    top = 1200;
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(screen.getByTestId('join-button-pinned')).toBeInTheDocument();

    // and what comes before it growing (an image loading) does too
    top = 300;
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(screen.queryByTestId('join-button-pinned')).not.toBeInTheDocument();
    top = 1200;
    act(() => resized());
    expect(screen.getByTestId('join-button-pinned')).toBeInTheDocument();

    rect.mockRestore();
    vi.unstubAllGlobals();
  });

  test('on phones, the default text is short', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    setDoc(LinkReach.PUBLIC);
    useResponsiveStore.setState({ isSmallMobile: true });

    view();

    const button = await screen.findByTestId('join-button');
    expect(button).toHaveTextContent('Join');
    expect(button).not.toHaveTextContent('Sign up');
    useResponsiveStore.setState({ isSmallMobile: false });
  });

  test('previewed as the public link, signed in: shown', async () => {
    fetchMock.get(`${API}/users/me/`, {
      id: 'u-1',
      email: 'me@example.com',
      full_name: 'Me',
      registration_status: 'approved',
    });
    setDoc(LinkReach.PUBLIC);
    useVisibilityPreviewStore.getState().startPreview('p-1', 'public');

    view();

    expect(await screen.findByTestId('join-button')).toBeInTheDocument();
  });

  test('editors see it, set its text, and are told who sees it', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    setDoc(LinkReach.PUBLIC);
    const onChange = vi.fn();

    view(true, onChange);

    expect(await screen.findByTestId('join-button')).toBeDisabled();
    expect(
      screen.getByText(/Shown only to people reading this page/),
    ).toBeInTheDocument();
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Text of the button' }),
      { target: { value: 'Join us' } },
    );
    expect(onChange).toHaveBeenCalledWith({ label: 'Join us' });
  });

  test('editors set the picture of the sign-up page by its address', async () => {
    fetchMock.get(`${API}/users/me/`, 401);
    setDoc(LinkReach.PUBLIC);
    const onChange = vi.fn();

    view(true, onChange);

    expect(
      await screen.findByText(
        'None chosen: the sign up / sign in page shows the page’s first image',
      ),
    ).toBeInTheDocument();
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Address of the picture' }),
      { target: { value: 'example.org/welcome.jpg' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(onChange).toHaveBeenCalledWith({
      picture: 'https://example.org/welcome.jpg',
    });
  });

  test('exports leave it out', () => {
    const paragraph = vi.fn(() => 'paragraph');
    const mappings = withJoinButtonMapping<{
      blockMapping: { paragraph: typeof paragraph; joinButton: unknown };
    }>({ blockMapping: { paragraph } });

    (mappings.blockMapping.joinButton as (block: { id: string }) => unknown)({
      id: 'b-1',
    });

    expect(paragraph).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'b-1', type: 'paragraph', content: [] }),
    );
  });

  test('leaves join buttons out of the HTML and Markdown exports', () => {
    const blocks = [
      { id: 'a', type: 'paragraph', children: [] },
      { id: 'b', type: 'joinButton', children: [] },
      {
        id: 'c',
        type: 'paragraph',
        children: [{ id: 'd', type: 'joinButton', children: [] }],
      },
    ];

    expect(withoutJoinButtons(blocks)).toEqual([
      { id: 'a', type: 'paragraph', children: [] },
      { id: 'c', type: 'paragraph', children: [] },
    ]);
  });
});
