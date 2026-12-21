/**
 * The join button seen by the exports (PDF, Word, ODT): nothing, as for
 * people signed in. An empty paragraph keeps the exporters' types simple.
 */
interface JoinButtonBlockLike {
  id: string;
}

const emptyParagraph = (block: JoinButtonBlockLike) => ({
  id: block.id,
  type: 'paragraph' as const,
  props: {
    textColor: 'default',
    backgroundColor: 'default',
    textAlignment: 'left',
  },
  content: [],
  children: [],
});

/** The exporter's mappings, with join buttons left out. */
export const withJoinButtonMapping = <
  M extends { blockMapping: Record<string, unknown> },
>(
  mappings: Omit<M, 'blockMapping'> & {
    blockMapping: Omit<M['blockMapping'], 'joinButton'>;
  },
): M => {
  const paragraphMapping = (mappings.blockMapping as Record<string, unknown>)
    .paragraph as (block: unknown, ...rest: unknown[]) => unknown;
  return {
    ...mappings,
    blockMapping: {
      ...mappings.blockMapping,
      joinButton: (block: JoinButtonBlockLike, ...rest: unknown[]) =>
        paragraphMapping(emptyParagraph(block), ...rest),
    },
  } as unknown as M;
};
