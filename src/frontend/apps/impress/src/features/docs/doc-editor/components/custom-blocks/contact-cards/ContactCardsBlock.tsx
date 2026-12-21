import { insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import { createReactBlockSpec } from '@blocknote/react';
import { Button } from '@gouvfr-lasuite/ui-components';
import { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { createGlobalStyle, css } from 'styled-components';

import { Box, Icon, Text } from '@/components';

import { DocsBlockNoteEditor } from '../../../types';

import {
  CONTACT_FIELDS,
  Contact,
  MAX_CONTACTS,
  emailHref,
  emptyContact,
  fullAddress,
  isEmptyContact,
  parseContacts,
  phoneHref,
  shortAddress,
  webHref,
} from './model';

const ContactCardsStyle = createGlobalStyle`
  .contact-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
    gap: 20px;
    width: 100%;
    padding: 6px 2px 10px;
  }
  .contact-card {
    min-width: 0;
    padding: 20px 24px;
    border: 1px solid rgba(16, 24, 40, 0.07);
    border-radius: 12px;
    background: #fff;
    box-shadow:
      0 1px 2px rgba(16, 24, 40, 0.05),
      0 4px 14px rgba(16, 24, 40, 0.07);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .contact-card__name {
    margin: 0;
    font-size: 1.15em;
    font-weight: 700;
  }
  .contact-card__role {
    color: var(--c--globals--colors--gray-600, #5d5d70);
  }
  .contact-card .contact-card__organisation,
  .bn-root .contact-card .contact-card__organisation,
  .contact-card-form input {
    font-weight: 400;
  }
  .contact-card__place {
    color: var(--c--globals--colors--gray-500, #79798c);
    font-size: 0.95em;
  }
  .contact-card__ways {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid rgba(16, 24, 40, 0.08);
  }
  .contact-card__way {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  /* every line on one row: what is too long ends with "…" (the whole text
     is in its tooltip) */
  .contact-card__name,
  .contact-card__role,
  .contact-card .contact-card__organisation,
  .contact-card__place,
  .contact-card__way > a,
  .contact-card__way > span {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow-wrap: normal;
  }
  /* phones: tighter cards and a slightly smaller text, so that more fits */
  @media (max-width: 600px) {
    .contact-cards {
      gap: 12px;
    }
    .contact-card {
      padding: 14px 16px;
      font-size: 0.92em;
    }
    .contact-card__ways {
      margin-top: 10px;
      padding-top: 10px;
    }
  }
  .contact-card__brand {
    flex: none;
  }
  .contact-card__way .material-icons,
  .contact-card__way [class*='material'] {
    flex: none;
    opacity: 0.55;
  }
  .bn-root .contact-card a,
  .contact-card a {
    color: var(--c--globals--colors--brand-600, #3e5de7);
    text-decoration: none;
  }
  .bn-root .contact-card a:hover,
  .contact-card a:hover {
    text-decoration: underline;
  }
`;

/** The marks of the services, drawn in their own colours. */
const BRAND_ICONS = {
  linkedin: {
    color: '#0A66C2',
    path: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  },
  linktree: {
    color: '#43E55E',
    path: 'm13.736 5.853 4.005-4.117 2.325 2.381-4.201 4.005h5.909v3.305h-5.937l4.229 4.108-2.325 2.334-5.741-5.769-5.741 5.769-2.325-2.325 4.229-4.108H2.226V8.122h5.909L3.934 4.117l2.325-2.381 4.005 4.117V0h3.472zm-3.472 10.306h3.472V24h-3.472z',
  },
} as const;

const BrandIcon = ({ brand }: { brand: keyof typeof BRAND_ICONS }) => (
  <svg
    className="contact-card__brand"
    viewBox="0 0 24 24"
    width="16"
    height="16"
    aria-hidden="true"
    focusable="false"
  >
    <path fill={BRAND_ICONS[brand].color} d={BRAND_ICONS[brand].path} />
  </svg>
);

const Way = ({
  icon,
  text,
  href,
  label,
  shown = (value: string) => value.trim(),
}: {
  icon: string | keyof typeof BRAND_ICONS;
  text: string;
  href: string | null;
  label: string;
  /** how the address reads on the card */
  shown?: (value: string) => string;
}) => {
  if (!text.trim()) {
    return null;
  }
  const external = !!href && /^https?:/i.test(href);
  return (
    <div className="contact-card__way">
      {icon in BRAND_ICONS ? (
        <BrandIcon brand={icon as keyof typeof BRAND_ICONS} />
      ) : (
        <Icon iconName={icon} $size="16px" aria-hidden="true" />
      )}
      {href ? (
        <a
          href={href}
          aria-label={`${label}: ${text.trim()}`}
          title={shown(text)}
          {...(external
            ? { target: '_blank', rel: 'noopener noreferrer' }
            : {})}
        >
          {shown(text)}
        </a>
      ) : (
        <span aria-label={`${label}: ${text.trim()}`} title={text.trim()}>
          {text.trim()}
        </span>
      )}
    </div>
  );
};

/** One person, as readers see them. */
export const ContactCard = ({ contact }: { contact: Contact }) => {
  const { t } = useTranslation();
  const ways = [
    contact.phone,
    contact.email,
    contact.website,
    contact.linktree,
    contact.linkedin,
  ].some((value) => value.trim());
  return (
    <div className="contact-card" data-testid="contact-card">
      {contact.name.trim() && (
        <p className="contact-card__name" title={contact.name.trim()}>
          {contact.name.trim()}
        </p>
      )}
      {contact.role.trim() && (
        <div className="contact-card__role" title={contact.role.trim()}>
          {contact.role.trim()}
        </div>
      )}
      {contact.organisation.trim() && (
        <div
          className="contact-card__organisation"
          title={contact.organisation.trim()}
        >
          {contact.organisation.trim()}
        </div>
      )}
      {contact.place.trim() && (
        <div className="contact-card__place" title={contact.place.trim()}>
          {contact.place.trim()}
        </div>
      )}
      {ways && (
        <div className="contact-card__ways">
          <Way
            icon="smartphone"
            text={contact.phone}
            href={phoneHref(contact.phone)}
            label={t('Phone', { description: 'Contact card: phone number' })}
          />
          <Way
            icon="alternate_email"
            text={contact.email}
            href={emailHref(contact.email)}
            label={t('E-mail', { description: 'Contact card: e-mail' })}
          />
          <Way
            icon="language"
            text={contact.website}
            href={webHref(contact.website)}
            shown={fullAddress}
            label={t('Website', { description: 'Contact card: website' })}
          />
          <Way
            icon="linktree"
            text={contact.linktree}
            href={webHref(contact.linktree)}
            shown={shortAddress}
            label="Linktree"
          />
          <Way
            icon="linkedin"
            text={contact.linkedin}
            href={webHref(contact.linkedin)}
            shown={shortAddress}
            label="LinkedIn"
          />
        </div>
      )}
    </div>
  );
};

const fieldLabel = (
  t: TFunction<'translation', undefined>,
  field: (typeof CONTACT_FIELDS)[number],
) =>
  ({
    name: t('Name', { description: 'Contact card field' }),
    role: t('Title or role', { description: 'Contact card field' }),
    organisation: t('Organisation', { description: 'Contact card field' }),
    place: t('City, country', { description: 'Contact card field' }),
    phone: t('Phone', { description: 'Contact card field' }),
    email: t('E-mail', { description: 'Contact card field' }),
    website: t('Website', { description: 'Contact card field' }),
    linkedin: t('LinkedIn address', { description: 'Contact card field' }),
    linktree: t('Linktree address', { description: 'Contact card field' }),
  })[field];

interface ContactCardsViewProps {
  contactsJson: string;
  editable: boolean;
  onChange: (contactsJson: string) => void;
}

/**
 * Collaborators: business cards of the people to contact, side by side,
 * each with a light shadow. Editors fill in one form per person.
 */
export const ContactCardsView = ({
  contactsJson,
  editable,
  onChange,
}: ContactCardsViewProps) => {
  const { t } = useTranslation();
  const contacts = parseContacts(contactsJson);
  const shown = contacts.filter((contact) => !isEmptyContact(contact));
  const save = (next: Contact[]) => onChange(JSON.stringify(next));

  if (!editable) {
    if (!shown.length) {
      return null;
    }
    return (
      <>
        <ContactCardsStyle />
        <div className="contact-cards" data-testid="contact-cards">
          {shown.map((contact, index) => (
            <ContactCard key={index} contact={contact} />
          ))}
        </div>
      </>
    );
  }

  const update = (index: number, change: Partial<Contact>) =>
    save(
      contacts.map((contact, i) =>
        i === index ? { ...contact, ...change } : contact,
      ),
    );
  const move = (index: number, by: number) => {
    const next = [...contacts];
    const [moved] = next.splice(index, 1);
    next.splice(index + by, 0, moved);
    save(next);
  };

  return (
    <Box $width="100%" $gap="sm">
      <ContactCardsStyle />
      {shown.length > 0 && (
        <div className="contact-cards">
          {shown.map((contact, index) => (
            <ContactCard key={index} contact={contact} />
          ))}
        </div>
      )}
      <Box
        $gap="sm"
        $padding="xs"
        $css={css`
          border: 1px dashed var(--c--contextuals--border--surface--primary);
          border-radius: 4px;
        `}
      >
        {contacts.map((contact, index) => (
          <Box
            key={index}
            $gap="2xs"
            className="contact-card-form"
            data-testid="contact-form"
          >
            <Box $direction="row" $align="center" $justify="space-between">
              <Text $size="sm" $weight="600">
                {contact.name.trim() ||
                  t('Contact {{number}}', {
                    description: 'Contact cards block: a contact with no name',
                    number: index + 1,
                  })}
              </Text>
              <Box $direction="row" $gap="3xs">
                <Button
                  size="small"
                  variant="tertiary"
                  disabled={index === 0}
                  aria-label={t('Move before', {
                    description: 'Contact cards block: moves a card earlier',
                  })}
                  icon={<Icon iconName="arrow_back" $size="16px" />}
                  onClick={() => move(index, -1)}
                />
                <Button
                  size="small"
                  variant="tertiary"
                  disabled={index === contacts.length - 1}
                  aria-label={t('Move after', {
                    description: 'Contact cards block: moves a card later',
                  })}
                  icon={<Icon iconName="arrow_forward" $size="16px" />}
                  onClick={() => move(index, 1)}
                />
                <Button
                  size="small"
                  variant="tertiary"
                  aria-label={t('Remove this contact', {
                    description: 'Contact cards block: removes a card',
                  })}
                  icon={<Icon iconName="delete" $size="16px" />}
                  onClick={() => save(contacts.filter((_, i) => i !== index))}
                />
              </Box>
            </Box>
            <Box
              $css={css`
                display: grid;
                grid-template-columns: repeat(
                  auto-fill,
                  minmax(min(100%, 200px), 1fr)
                );
                gap: 6px;
              `}
            >
              {CONTACT_FIELDS.map((field) => (
                <Box
                  key={field}
                  as="input"
                  type="text"
                  value={contact[field]}
                  placeholder={fieldLabel(t, field)}
                  aria-label={fieldLabel(t, field)}
                  maxLength={200}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    update(index, { [field]: event.target.value })
                  }
                  $css={css`
                    min-width: 0;
                    padding: 4px 8px;
                    font: inherit;
                    border: 1px solid
                      var(--c--contextuals--border--surface--primary);
                    border-radius: 4px;
                  `}
                />
              ))}
            </Box>
          </Box>
        ))}
        <Box $direction="row" $align="center" $gap="xs">
          <Button
            size="small"
            variant="secondary"
            disabled={contacts.length >= MAX_CONTACTS}
            icon={<Icon iconName="person_add" $size="16px" />}
            onClick={() => save([...contacts, emptyContact()])}
          >
            {t('Add a contact', {
              description: 'Contact cards block: adds a card',
            })}
          </Button>
          <Text $size="xs" $variation="secondary">
            {t('Empty fields are not shown.', {
              description: 'Contact cards block: help under the forms',
            })}
          </Text>
        </Box>
      </Box>
    </Box>
  );
};

export const ContactCardsBlock = createReactBlockSpec(
  {
    type: 'contactCards',
    content: 'none',
    propSchema: {
      // the contacts, as JSON: [{ name, role, organisation, place, phone,
      // email, website, linktree, linkedin }]
      contacts: { default: JSON.stringify([emptyContact()]) },
    },
  },
  {
    render: ({ block, editor }) => (
      <Box
        $width="100%"
        contentEditable={false}
        draggable={false}
        data-testid="contact-cards-block"
      >
        <ContactCardsView
          contactsJson={block.props.contacts}
          editable={editor.isEditable}
          onChange={(contacts) =>
            editor.updateBlock(block, { props: { contacts } })
          }
        />
      </Box>
    ),
    // copied or exported HTML: the cards as readers see them
    toExternalHTML: ({ block }) => (
      <ContactCardsView
        contactsJson={block.props.contacts}
        editable={false}
        onChange={() => undefined}
      />
    ),
  },
);

export const getContactCardsReactSlashMenuItems = (
  editor: DocsBlockNoteEditor,
  t: TFunction<'translation', undefined>,
  group: string,
) => [
  {
    title: t('Contact cards', {
      description: 'Name of the contact cards block',
    }),
    onItemClick: () => {
      insertOrUpdateBlockForSlashMenu(editor, { type: 'contactCards' });
    },
    aliases: [
      t('contacts', {
        description: 'Search keyword for the contact cards block',
      }),
      t('business cards', {
        description: 'Search keyword for the contact cards block',
      }),
      'vcard',
      'people',
    ],
    group,
    icon: <Icon iconName="contact_page" $size="18px" />,
    subtext: t('Business cards of the people to contact', {
      description: 'Description of the contact cards block in the slash menu',
    }),
  },
];
