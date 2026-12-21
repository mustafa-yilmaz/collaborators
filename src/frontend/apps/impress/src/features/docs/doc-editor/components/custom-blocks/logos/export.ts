import { parseLogos } from './model';

/**
 * Logos seen by the exports (PDF, Word, ODT): a paragraph naming them, each
 * linking to its site when it has one.
 */

interface LogosBlockLike {
  id: string;
  props: { logos?: string; caption?: string };
}

export const logosAsParagraph = (block: LogosBlockLike) => {
  const logos = parseLogos(block.props.logos ?? '[]').filter(
    (logo) => logo.name,
  );
  const caption = (block.props.caption ?? '').trim();
  const text = (value: string) => ({
    type: 'text' as const,
    text: value,
    styles: {},
  });
  return {
    id: block.id,
    type: 'paragraph' as const,
    props: {
      textColor: 'default',
      backgroundColor: 'default',
      textAlignment: 'center',
    },
    content: [
      // the title first, in bold, then the names
      ...(caption
        ? [
            { type: 'text' as const, text: caption, styles: { bold: true } },
            ...(logos.length ? [text(' · ')] : []),
          ]
        : []),
      ...logos.flatMap((logo, index) => [
        ...(index ? [text(' · ')] : []),
        logo.href
          ? {
              type: 'link' as const,
              href: logo.href,
              content: [text(logo.name)],
            }
          : text(logo.name),
      ]),
    ],
    children: [],
  };
};

/** The exporter's mappings, with logos written as a paragraph. */
export const withLogosMapping = <
  M extends { blockMapping: Record<string, unknown> },
>(
  mappings: Omit<M, 'blockMapping'> & {
    blockMapping: Omit<M['blockMapping'], 'logos'>;
  },
): M => {
  const paragraphMapping = (mappings.blockMapping as Record<string, unknown>)
    .paragraph as (block: unknown, ...rest: unknown[]) => unknown;
  return {
    ...mappings,
    blockMapping: {
      ...mappings.blockMapping,
      logos: (block: LogosBlockLike, ...rest: unknown[]) =>
        paragraphMapping(logosAsParagraph(block), ...rest),
    },
  } as unknown as M;
};
