import { safeLink } from '../loop-table/richText';

/** Collaborators: one person of a contact cards block. */
export interface Contact {
  name: string;
  role: string;
  organisation: string;
  place: string;
  phone: string;
  email: string;
  website: string;
  linkedin: string;
  linktree: string;
}

export const CONTACT_FIELDS = [
  'name',
  'role',
  'organisation',
  'place',
  'phone',
  'email',
  'website',
  'linktree',
  'linkedin',
] as const satisfies readonly (keyof Contact)[];

export const MAX_CONTACTS = 12;
const MAX_FIELD = 200;

export const emptyContact = (): Contact => ({
  name: '',
  role: '',
  organisation: '',
  place: '',
  phone: '',
  email: '',
  website: '',
  linkedin: '',
  linktree: '',
});

/** The contacts kept in the block, whatever was stored. */
export const parseContacts = (json: string): Contact[] => {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.slice(0, MAX_CONTACTS).map((item) => {
    const contact = emptyContact();
    if (item && typeof item === 'object') {
      CONTACT_FIELDS.forEach((field) => {
        const fieldValue = (item as Record<string, unknown>)[field];
        if (typeof fieldValue === 'string') {
          contact[field] = fieldValue.slice(0, MAX_FIELD);
        }
      });
    }
    return contact;
  });
};

export const isEmptyContact = (contact: Contact) =>
  CONTACT_FIELDS.every((field) => !contact[field].trim());

/** Where each way to reach someone leads, or null when it can't be opened. */
export const phoneHref = (phone: string) => {
  const digits = phone.replace(/[^\d+]/g, '');
  return digits.replace(/\+/g, '').length >= 4 ? `tel:${digits}` : null;
};

export const emailHref = (email: string) => {
  const value = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? `mailto:${value}` : null;
};

export const webHref = (address: string) => {
  const href = safeLink(address);
  return href && /^https?:/i.test(href) ? href : null;
};

/** A profile address as people read it: without its scheme, "www." and last slash. */
export const shortAddress = (address: string) =>
  address
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');

/** A website as people read it: in full, with its scheme, without last slash. */
export const fullAddress = (address: string) =>
  (webHref(address) ?? address.trim()).replace(/\/$/, '');
