import { fireEvent, render, screen } from '@testing-library/react';
import fetchMock from 'fetch-mock';
import { beforeEach, describe, expect, test } from 'vitest';
import * as Y from 'yjs';

import { Doc, LinkReach } from '@/docs/doc-management/types';
import { AppWrapper } from '@/tests/utils';

import { EditingViewDefault } from '../EditingView';
import { EditingViewTabs } from '../EditingViewTabs';
import { useEditingViewStore } from '../useVisibleContentStore';
import { setBlockVisibility } from '../visibility';

const API = 'http://test.jest/api/v1.0';

const doc = (reach: LinkReach) =>
  ({ id: 'p-1', computed_link_reach: reach }) as Doc;

const editing = (reach: LinkReach, ydoc = new Y.Doc()) =>
  render(
    <>
      <EditingViewDefault doc={doc(reach)} ydoc={ydoc} />
      <EditingViewTabs docId="p-1" />
    </>,
    { wrapper: AppWrapper },
  );

describe('the editing views under the Editing button', () => {
  beforeEach(() => {
    fetchMock.hardReset();
    fetchMock.mockGlobal();
    fetchMock.get(`${API}/config/`, {});
    useEditingViewStore.setState({
      docId: undefined,
      view: undefined,
      isCollapsed: false,
    });
  });

  test('on a public page: signed-in view first and chosen', () => {
    editing(LinkReach.PUBLIC);

    const tabs = screen.getAllByRole('radio');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Signed-in view',
      'Public link view',
      'All blocks',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-checked', 'true');
    expect(useEditingViewStore.getState().view).toBe('signed-in');
    expect(
      screen.getByText(
        'Blocks you add here are shown only to signed-in people.',
      ),
    ).toBeInTheDocument();
  });

  test('chooses another view, and again the signed-in one next time', () => {
    const { unmount } = editing(LinkReach.PUBLIC);

    fireEvent.click(screen.getByRole('radio', { name: 'All blocks' }));
    expect(useEditingViewStore.getState().view).toBe('all');

    unmount();
    expect(useEditingViewStore.getState().view).toBeUndefined();

    editing(LinkReach.PUBLIC);
    expect(useEditingViewStore.getState().view).toBe('signed-in');
  });

  test('folds away to the view edited, and unfolds', () => {
    editing(LinkReach.PUBLIC);

    fireEvent.click(
      screen.getByRole('button', { name: 'Hide the editing views' }),
    );
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    const folded = screen.getByRole('button', {
      name: 'Show the editing views (Signed-in view)',
    });

    fireEvent.click(folded);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  test('not offered on a private page with no blocks kept apart', () => {
    editing(LinkReach.RESTRICTED);

    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(useEditingViewStore.getState().view).toBeUndefined();
  });

  test('offered on a private page with blocks kept for one audience', () => {
    const ydoc = new Y.Doc();
    setBlockVisibility(ydoc, 'b-1', 'public');
    editing(LinkReach.RESTRICTED, ydoc);

    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
  });
});
