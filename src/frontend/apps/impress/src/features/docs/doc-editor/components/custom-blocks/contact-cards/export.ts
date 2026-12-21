import { isEmptyContact, parseContacts } from './model';

/**
 * Contact cards seen by the exports (PDF, Word, ODT): one paragraph, each
 * person's name in bold followed by the rest, separated by " · ".
 */

interface ContactCardsBlockLike {
  id: string;
  props: { contacts?: string };
}

const text = (value: string, bold = false) => ({
  type: 'text' as const,
  text: value,
  styles: bold ? { bold: true } : {},
});

export const contactsAsParagraph = (block: ContactCardsBlockLike) => ({
  id: block.id,
  type: 'paragraph' as const,
  props: {
    textColor: 'default',
    backgroundColor: 'default',
    textAlignment: 'left',
  },
  content: parseContacts(block.props.contacts ?? '[]')
    .filter((contact) => !isEmptyContact(contact))
    .flatMap((contact, index) => {
      const rest = [
        contact.role,
        contact.organisation,
        contact.place,
        contact.phone,
        contact.email,
        contact.website,
        contact.linkedin,
        contact.linktree,
      ]
        .map((value) => value.trim())
        .filter(Boolean);
      const name = contact.name.trim();
      return [
        ...(index ? [text(' — ')] : []),
        ...(name ? [text(name, true)] : []),
        ...(name && rest.length ? [text(' · ')] : []),
        ...(rest.length ? [text(rest.join(' · '))] : []),
      ];
    }),
  children: [],
});

/** The exporter's mappings, with contact cards written as paragraphs. */
export const withContactCardsMapping = <
  M extends { blockMapping: Record<string, unknown> },
>(
  mappings: Omit<M, 'blockMapping'> & {
    blockMapping: Omit<M['blockMapping'], 'contactCards'>;
  },
): M => {
  const paragraphMapping = (mappings.blockMapping as Record<string, unknown>)
    .paragraph as (block: unknown, ...rest: unknown[]) => unknown;
  return {
    ...mappings,
    blockMapping: {
      ...mappings.blockMapping,
      contactCards: (block: ContactCardsBlockLike, ...rest: unknown[]) =>
        paragraphMapping(contactsAsParagraph(block), ...rest),
    },
  } as unknown as M;
};
