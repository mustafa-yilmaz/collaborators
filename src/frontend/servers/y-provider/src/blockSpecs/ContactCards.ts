import { createBlockSpec } from '@blocknote/core';

// Collaborators: business cards of the people to contact. Must stay in sync
// with the frontend's ContactCardsBlock propSchema
// (custom-blocks/contact-cards/ContactCardsBlock.tsx).
const contactCardsConfig = {
  type: 'contactCards' as const,
  propSchema: {
    // the contacts, as JSON: [{ name, role, organisation, place, phone,
    // email, website, linktree, linkedin }]
    contacts: { default: '[]' as string },
  },
  content: 'none' as const,
};

const FIELDS = [
  'name',
  'role',
  'organisation',
  'place',
  'phone',
  'email',
  'website',
  'linktree',
  'linkedin',
] as const;

type Contact = Record<(typeof FIELDS)[number], string>;

/** The filled contacts of a block. */
export const contactsOf = (raw: string): Contact[] => {
  let value: unknown;
  try {
    value = JSON.parse(raw || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item: unknown) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return Object.fromEntries(
        FIELDS.map((field) => [
          field,
          typeof entry[field] === 'string' ? entry[field].trim() : '',
        ]),
      ) as Contact;
    })
    .filter((contact) => FIELDS.some((field) => contact[field]));
};

const webHref = (address: string) => {
  const value = /^www\./i.test(address) ? `https://${address}` : address;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? value
      : '';
  } catch {
    return '';
  }
};

const emailHref = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `mailto:${email}` : '';

// Outside the app (HTML and Markdown exports, the text of the page) each
// contact is a paragraph: the name in bold, then a line per detail, the
// addresses as links.
const buildContactCardsDom = (block: { props: { contacts: string } }) => {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-content-type', 'contactCards');
  contactsOf(block.props.contacts).forEach((contact) => {
    const paragraph = document.createElement('p');
    const lines: Node[][] = [];
    if (contact.name) {
      const strong = document.createElement('strong');
      strong.textContent = contact.name;
      lines.push([strong]);
    }
    (['role', 'organisation', 'place', 'phone'] as const).forEach((field) => {
      if (contact[field]) {
        lines.push([document.createTextNode(contact[field])]);
      }
    });
    (
      [
        ['email', emailHref],
        ['website', webHref],
        ['linktree', webHref],
        ['linkedin', webHref],
      ] as const
    ).forEach(([field, hrefOf]) => {
      if (!contact[field]) {
        return;
      }
      const href = hrefOf(contact[field]);
      if (href) {
        const link = document.createElement('a');
        link.setAttribute('href', href);
        link.textContent = contact[field];
        lines.push([link]);
      } else {
        lines.push([document.createTextNode(contact[field])]);
      }
    });
    lines.forEach((nodes, index) => {
      if (index) {
        paragraph.appendChild(document.createElement('br'));
      }
      nodes.forEach((node) => paragraph.appendChild(node));
    });
    wrapper.appendChild(paragraph);
  });
  return wrapper;
};

export const ContactCardsBlock = createBlockSpec(contactCardsConfig, {
  render: (block) => ({ dom: buildContactCardsDom(block) }),
  toExternalHTML: (block) => ({ dom: buildContactCardsDom(block) }),
});
