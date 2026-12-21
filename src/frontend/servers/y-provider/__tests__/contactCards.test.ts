import { describe, expect, it } from 'vitest';

import { contactsOf } from '@/blockSpecs/ContactCards';

describe('contact cards on the server', () => {
  it('keeps the filled contacts and their text fields', () => {
    expect(
      contactsOf(
        JSON.stringify([
          { name: ' Feras ', email: 'f@example.com', x: 1 },
          { name: '' },
          null,
        ]),
      ),
    ).toEqual([
      {
        name: 'Feras',
        role: '',
        organisation: '',
        place: '',
        phone: '',
        email: 'f@example.com',
        website: '',
        linkedin: '',
        linktree: '',
      },
    ]);
    expect(contactsOf('nope')).toEqual([]);
  });
});
