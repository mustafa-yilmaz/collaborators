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
  .contact-card__organisation {
    font-weight: 600;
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

const Way = ({
  icon,
  text,
  href,
  label,
}: {
  icon: string;
  text: string;
  href: string | null;
  label: string;
}) => {
  if (!text.trim()) {
    return null;
  }
  const external = !!href && /^https?:/i.test(href);
  return (
    <div className="contact-card__way">
      <Icon iconName={icon} $size="16px" aria-hidden="true" />
      {href ? (
        <a
          href={href}
          aria-label={`${label}: ${text.trim()}`}
          {...(external
            ? { target: '_blank', rel: 'noopener noreferrer' }
            : {})}
        >
          {external ? shortAddress(text) : text.trim()}
        </a>
      ) : (
        <span aria-label={`${label}: ${text.trim()}`}>{text.trim()}</span>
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
    contact.linkedin,
  ].some((value) => value.trim());
  return (
    <div className="contact-card" data-testid="contact-card">
      {contact.name.trim() && (
        <p className="contact-card__name">{contact.name.trim()}</p>
      )}
      {contact.role.trim() && (
        <div className="contact-card__role">{contact.role.trim()}</div>
      )}
      {contact.organisation.trim() && (
        <div className="contact-card__organisation">
          {contact.organisation.trim()}
        </div>
      )}
      {contact.place.trim() && (
        <div className="contact-card__place">{contact.place.trim()}</div>
      )}
      {ways && (
        <div className="contact-card__ways">
          <Way
            icon="call"
            text={contact.phone}
            href={phoneHref(contact.phone)}
            label={t('Phone', { description: 'Contact card: phone number' })}
          />
          <Way
            icon="mail"
            text={contact.email}
            href={emailHref(contact.email)}
            label={t('E-mail', { description: 'Contact card: e-mail' })}
          />
          <Way
            icon="language"
            text={contact.website}
            href={webHref(contact.website)}
            label={t('Website', { description: 'Contact card: website' })}
          />
          <Way
            icon="work"
            text={contact.linkedin}
            href={webHref(contact.linkedin)}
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
          <Box key={index} $gap="2xs" data-testid="contact-form">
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
      // email, website, linkedin }]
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
