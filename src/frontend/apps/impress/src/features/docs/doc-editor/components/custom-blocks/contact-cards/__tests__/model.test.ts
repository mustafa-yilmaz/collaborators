import { describe, expect, it } from 'vitest';

import {
  emailHref,
  fullAddress,
  parseContacts,
  phoneHref,
  shortAddress,
  webHref,
} from '../model';

describe('contact cards model', () => {
  it('keeps only known text fields', () => {
    expect(parseContacts('[{"name":"Feras","email":3,"x":"y"}, null]')).toEqual(
      [
        expect.objectContaining({ name: 'Feras', email: '' }),
        expect.objectContaining({ name: '' }),
      ],
    );
    expect(parseContacts('not json')).toEqual([]);
  });

  it('links phones, e-mails and web addresses', () => {
    expect(phoneHref('+90 536 941 98 50')).toBe('tel:+905369419850');
    expect(emailHref('me@example.eu')).toBe('mailto:me@example.eu');
    expect(emailHref('me@')).toBeNull();
    expect(webHref('www.example.com')).toBe('https://www.example.com');
    expect(webHref('javascript:alert(1)')).toBeNull();
    expect(shortAddress('http://www.linkedin.com/in/someone/')).toBe(
      'linkedin.com/in/someone',
    );
    expect(fullAddress('www.railwaysconsultant.com')).toBe(
      'https://www.railwaysconsultant.com',
    );
  });
});
