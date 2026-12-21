import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

import { AppWrapper } from '@/tests/utils';

import { LogosDisplay } from '../LogosDisplay';
import { LogosEditor } from '../LogosEditor';
import { logosAsParagraph } from '../export';
import {
  Logo,
  asDisplay,
  copiesToFill,
  coverflowTurnAt,
  moveLogo,
  nameFromFile,
  nearestCard,
  nextRotation,
  normalizeLink,
  parseLogos,
  serializeLogos,
  slotsFor,
  startRotation,
  staticColumns,
} from '../model';

const ACME: Logo = {
  src: 'https://cdn.example.org/acme.svg',
  name: 'Acme',
  href: 'https://acme.example.org',
  about: 'Makers of everything, since 1949.',
};
const GLOBEX: Logo = {
  src: 'https://cdn.example.org/globex.png',
  name: 'Globex',
  href: '',
  about: '',
};

describe('the logos of a block', () => {
  test('come back as they were kept', () => {
    expect(parseLogos(serializeLogos([ACME, GLOBEX]))).toEqual([ACME, GLOBEX]);
  });

  test('leave out what is broken or unsafe', () => {
    expect(parseLogos('not json')).toEqual([]);
    expect(parseLogos('{"src":"x"}')).toEqual([]);
    expect(
      parseLogos(
        JSON.stringify([
          { src: 'javascript:alert(1)', name: 'Bad' },
          { src: ACME.src, name: 'Acme', href: 'javascript:alert(1)' },
          null,
        ]),
      ),
    ).toEqual([{ src: ACME.src, name: 'Acme', href: '', about: '' }]);
  });

  test('are named after their file and moved one place at a time', () => {
    expect(nameFromFile('acme-logo_final.svg')).toBe('acme logo final');
    expect(moveLogo([ACME, GLOBEX], 1, -1)).toEqual([GLOBEX, ACME]);
    expect(moveLogo([ACME, GLOBEX], 0, -1)).toEqual([ACME, GLOBEX]);
  });

  test('link to typed addresses made whole', () => {
    expect(normalizeLink('example.org')).toBe('https://example.org');
    expect(normalizeLink('example.org:8080/a.svg')).toBe(
      'https://example.org:8080/a.svg',
    );
    expect(normalizeLink('javascript:alert(1)')).toBe('');
    expect(normalizeLink('  ')).toBe('');
  });

  test('repeat enough to fill the scrolling strip', () => {
    expect(copiesToFill(1000, 300)).toBe(5);
    expect(copiesToFill(300, 1000)).toBe(2);
    expect(copiesToFill(300, 0)).toBe(2);
  });

  test('saved in two rows (no longer offered) scroll', () => {
    expect(asDisplay('rows')).toBe('scroll');
    expect(asDisplay('static')).toBe('static');
    expect(asDisplay(undefined)).toBe('scroll');
  });

  test('standing still, in rows as even as the width allows', () => {
    // a phone: a few in each row
    expect(staticColumns(360, 'medium', 7)).toBe(2);
    // 5 would fit: 4 and 3 rather than 5 and 2
    expect(staticColumns(760, 'medium', 7)).toBe(4);
    expect(staticColumns(2000, 'medium', 7)).toBe(7);
    expect(staticColumns(2000, 'medium', 1)).toBe(1);
  });

  test('in a coverflow, turn away from the middle on both sides', () => {
    const middle = coverflowTurnAt(0);
    expect(Math.abs(middle.rotate)).toBe(0);
    expect(middle.scale).toBe(1);
    expect(middle.opacity).toBe(1);
    const right = coverflowTurnAt(1);
    const left = coverflowTurnAt(-1);
    expect(right.rotate).toBeCloseTo(-55);
    expect(left.rotate).toBeCloseTo(55);
    expect(right.translate).toBeCloseTo(30);
    expect(right.scale).toBeCloseTo(0.75);
    expect(coverflowTurnAt(5)).toEqual(right);
    expect(nearestCard([50, 150, 250], 160)).toBe(1);
  });

  test('rotate through every logo, never twice on screen', () => {
    expect(slotsFor(360, 'medium', 10)).toBe(2);
    expect(slotsFor(2000, 'medium', 10)).toBe(6);
    // always one logo waiting, so that a few logos still rotate
    expect(slotsFor(2000, 'medium', 3)).toBe(2);
    expect(slotsFor(2000, 'medium', 2)).toBe(1);
    let rotation = startRotation(3);
    const seen = new Set(rotation.shown);
    for (let i = 0; i < 12; i++) {
      rotation = nextRotation(rotation, 7);
      expect(new Set(rotation.shown).size).toBe(3);
      rotation.shown.forEach((index) => seen.add(index));
    }
    expect(seen.size).toBe(7);
    expect(nextRotation(startRotation(3), 3)).toEqual(startRotation(3));
  });

  test('are their names in the exports', () => {
    const paragraph = logosAsParagraph({
      id: 'b1',
      props: { logos: serializeLogos([ACME, GLOBEX]) },
    });
    expect(paragraph.type).toBe('paragraph');
    expect(paragraph.content).toEqual([
      {
        type: 'link',
        href: ACME.href,
        content: [{ type: 'text', text: 'Acme', styles: {} }],
      },
      { type: 'text', text: ' · ', styles: {} },
      { type: 'text', text: 'Globex', styles: {} },
    ]);
  });
});

describe('the logos shown', () => {
  test('standing still, each named once, linked when it has a link', () => {
    render(
      <LogosDisplay
        logos={[ACME, GLOBEX]}
        display="static"
        speed="slow"
        size="medium"
        grayscale={false}
      />,
      { wrapper: AppWrapper },
    );
    expect(screen.getByTestId('logos-static')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Acme' })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', ACME.href);
    expect(screen.getByRole('link')).toHaveAttribute('target', '_blank');
  });

  test('scrolling, their copies hidden from screen readers and Tab', () => {
    render(
      <LogosDisplay
        logos={[ACME, GLOBEX]}
        display="scroll"
        speed="slow"
        size="medium"
        grayscale
      />,
      { wrapper: AppWrapper },
    );
    expect(screen.getByTestId('logos-scroll')).toBeInTheDocument();
    expect(screen.getAllByTestId('logos-item').length).toBeGreaterThan(2);
    // only the first row is read out and reached
    expect(screen.getAllByRole('img', { name: 'Acme' })).toHaveLength(1);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});

describe('the logos moving in other ways', () => {
  const MANY = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => ({
    src: `https://cdn.example.org/${name}.svg`,
    name,
    href: '',
    about: '',
  }));

  test('rotating, a few spots changing one at a time', () => {
    render(
      <LogosDisplay
        logos={MANY}
        display="rotate"
        speed="slow"
        size="medium"
        grayscale={false}
      />,
      { wrapper: AppWrapper },
    );
    expect(screen.getByTestId('logos-rotate')).toBeInTheDocument();
    expect(screen.getAllByTestId('logos-slot')).toHaveLength(4);
    // every logo is read out and reached by Tab, the spots are not
    expect(screen.getAllByRole('img')).toHaveLength(MANY.length);
    expect(screen.getByTestId('logos-all').children).toHaveLength(MANY.length);
  });
});

describe('the logos swiped through', () => {
  test('one card each, the row reached by Tab to scroll by keyboard', () => {
    render(
      <LogosDisplay
        logos={[ACME, GLOBEX]}
        display="coverflow"
        speed="slow"
        size="medium"
        grayscale={false}
      />,
      { wrapper: AppWrapper },
    );
    const row = screen.getByTestId('logos-coverflow');
    expect(row).toHaveAttribute('tabindex', '0');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'Globex' })).toBeInTheDocument();
  });
});

describe('the settings of the logos', () => {
  test('keep a name of several words, saved on leaving the field', () => {
    const onChange = vi.fn();
    render(
      <LogosEditor
        caption=""
        logos={[GLOBEX]}
        display="scroll"
        speed="slow"
        size="medium"
        grayscale={false}
        onChange={onChange}
        onDone={() => {}}
      />,
      { wrapper: AppWrapper },
    );
    const name = screen.getByLabelText('Name of the institution');
    fireEvent.change(name, { target: { value: 'Acme ' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: 'Acme Corp' } });
    fireEvent.blur(name);
    expect(onChange).toHaveBeenCalledWith({
      logos: [{ ...GLOBEX, name: 'Acme Corp' }],
    });
  });

  test('show a name changed elsewhere, and do not write it back', () => {
    const onChange = vi.fn();
    const props = {
      caption: '',
      display: 'scroll' as const,
      speed: 'slow' as const,
      size: 'medium' as const,
      grayscale: false,
      onChange,
      onDone: () => {},
    };
    const { rerender } = render(<LogosEditor logos={[GLOBEX]} {...props} />, {
      wrapper: AppWrapper,
    });
    rerender(
      <LogosEditor logos={[{ ...GLOBEX, name: 'Globex Inc' }]} {...props} />,
    );
    const name = screen.getByLabelText('Name of the institution');
    expect(name).toHaveValue('Globex Inc');
    fireEvent.focus(name);
    fireEvent.blur(name);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('keep every upload that ends before the page shows them', async () => {
    const onChange = vi.fn();
    const upload = vi.fn((file: File) =>
      Promise.resolve(`https://cdn.example.org/${file.name}`),
    );
    render(
      <LogosEditor
        caption=""
        logos={[]}
        display="scroll"
        speed="slow"
        size="medium"
        grayscale={false}
        upload={upload}
        onChange={onChange}
        onDone={() => {}}
      />,
      { wrapper: AppWrapper },
    );
    const image = (name: string) =>
      new File(['<svg/>'], name, { type: 'image/svg+xml' });
    fireEvent.change(screen.getByTestId('logos-file-input'), {
      target: { files: [image('a.svg'), image('b.svg')] },
    });
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(onChange).toHaveBeenLastCalledWith({
      logos: [
        {
          src: 'https://cdn.example.org/a.svg',
          name: 'a',
          href: '',
          about: '',
        },
        {
          src: 'https://cdn.example.org/b.svg',
          name: 'b',
          href: '',
          about: '',
        },
      ],
    });
  });

  test('turn grey on and off', () => {
    const onChange = vi.fn();
    const props = {
      logos: [GLOBEX],
      display: 'scroll' as const,
      speed: 'slow' as const,
      size: 'medium' as const,
      onChange,
      onDone: () => {},
    };
    const { rerender } = render(
      <LogosEditor caption="" {...props} grayscale={false} />,
      {
        wrapper: AppWrapper,
      },
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Grey until pointed at' }),
    );
    expect(onChange).toHaveBeenLastCalledWith({ grayscale: true });
    rerender(<LogosEditor caption="" {...props} grayscale />);
    expect(
      screen.getByRole('button', { name: 'Grey until pointed at' }),
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'In colour' }));
    expect(onChange).toHaveBeenLastCalledWith({ grayscale: false });
  });

  test('take an image address without its https://', () => {
    const onChange = vi.fn();
    render(
      <LogosEditor
        caption=""
        logos={[]}
        display="scroll"
        speed="slow"
        size="medium"
        grayscale={false}
        onChange={onChange}
        onDone={() => {}}
      />,
      { wrapper: AppWrapper },
    );
    fireEvent.change(screen.getByLabelText('Image address'), {
      target: { value: 'cdn.example.org/logo.svg' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onChange).toHaveBeenCalledWith({
      logos: [
        {
          src: 'https://cdn.example.org/logo.svg',
          name: '',
          href: '',
          about: '',
        },
      ],
    });
  });
});

describe('the badge of a logo', () => {
  test('tells who it is of on hover, the logos standing still', async () => {
    render(
      <LogosDisplay
        logos={[ACME, GLOBEX]}
        display="scroll"
        speed="slow"
        size="medium"
        grayscale={false}
      />,
      { wrapper: AppWrapper },
    );
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('aria-description', ACME.about);
    fireEvent.mouseEnter(link);
    const badge = await screen.findByTestId('logos-badge');
    expect(badge).toHaveTextContent('Acme');
    expect(badge).toHaveTextContent(ACME.about);
    expect(badge).toHaveTextContent('acme.example.org');
    // the logo itself, bigger
    expect(badge.querySelector('img')).toHaveAttribute('src', ACME.src);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('logos-badge')).not.toBeInTheDocument(),
    );
  });
});

describe('the title of a logos block', () => {
  test('is saved on leaving its field, trimmed', () => {
    const onChange = vi.fn();
    render(
      <LogosEditor
        caption=""
        logos={[ACME]}
        display="scroll"
        speed="slow"
        size="medium"
        grayscale={false}
        onChange={onChange}
        onDone={() => {}}
      />,
      { wrapper: AppWrapper },
    );
    const field = screen.getByLabelText(
      'Title (optional, shown above the logos)',
    );
    fireEvent.change(field, { target: { value: '  Our partners ' } });
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledWith({ caption: 'Our partners' });
  });

  test('comes first, in bold, in the exports', () => {
    const paragraph = logosAsParagraph({
      id: 'b1',
      props: { logos: serializeLogos([GLOBEX]), caption: 'Our partners' },
    });
    expect(paragraph.content).toEqual([
      { type: 'text', text: 'Our partners', styles: { bold: true } },
      { type: 'text', text: ' · ', styles: {} },
      { type: 'text', text: 'Globex', styles: {} },
    ]);
  });
});
