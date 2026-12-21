import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

import { AppWrapper } from '@/tests/utils';

import { ContactCardsView } from '../ContactCardsBlock';
import { emptyContact } from '../model';

const contacts = JSON.stringify([
  {
    ...emptyContact(),
    name: 'Feras Naser',
    role: 'Railway System Engineer',
    phone: '+962 7 9130 5808',
    email: 'feras@example.com',
    website: 'www.railwaysconsultant.com',
  },
  emptyContact(),
]);

describe('the contact cards block', () => {
  test('readers see a card per filled contact, with links', () => {
    render(
      <ContactCardsView
        contactsJson={contacts}
        editable={false}
        onChange={vi.fn()}
      />,
      { wrapper: AppWrapper },
    );

    expect(screen.getAllByTestId('contact-card')).toHaveLength(1);
    expect(screen.getByText('Feras Naser')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /feras@example.com/ }),
    ).toHaveAttribute('href', 'mailto:feras@example.com');
    expect(
      screen.getByRole('link', { name: /railwaysconsultant/ }),
    ).toHaveAttribute('href', 'https://www.railwaysconsultant.com');
    expect(screen.getByRole('link', { name: /9130/ })).toHaveAttribute(
      'href',
      'tel:+962791305808',
    );
  });

  test('editors fill in a form per contact and add more', () => {
    const onChange = vi.fn();
    render(
      <ContactCardsView contactsJson={contacts} editable onChange={onChange} />,
      { wrapper: AppWrapper },
    );

    expect(screen.getAllByTestId('contact-form')).toHaveLength(2);
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Name' })[1], {
      target: { value: 'Mustafa' },
    });
    expect(JSON.parse(onChange.mock.calls[0][0] as string)[1].name).toBe(
      'Mustafa',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add a contact' }));
    expect(JSON.parse(onChange.mock.calls[1][0] as string)).toHaveLength(3);
  });
});
