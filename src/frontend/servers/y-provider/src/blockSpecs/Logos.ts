import { createBlockSpec } from '@blocknote/core';

// Collaborators: logos shown scrolling or standing still in a page. Must stay
// in sync with the frontend's LogosBlock propSchema
// (custom-blocks/logos/LogosBlock.tsx).
const logosPropSchema = {
  // the logos, as JSON: [{ src, name, href, about? }]
  logos: { default: '[]' as string },
  // a title shown above the logos
  caption: { default: '' as string },
  // scroll, rotate or static; no list of values, as blocks saved with the
  // two rows or the coverflow (both removed) keep that value
  display: { default: 'scroll' as string },
  speed: {
    default: 'slow' as const,
    values: ['slow', 'medium', 'fast'] as const,
  },
  size: {
    default: 'medium' as const,
    values: ['small', 'medium', 'large'] as const,
  },
  grayscale: { default: false as boolean },
} as const;

const logosConfig = {
  type: 'logos' as const,
  propSchema: logosPropSchema,
  content: 'none' as const,
};

const isWebUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

/** The named logos of a block, with their links when safe. */
export const logosOf = (raw: string) => {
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
      const name = typeof entry.name === 'string' ? entry.name.trim() : '';
      const href = typeof entry.href === 'string' ? entry.href.trim() : '';
      return { name, href: isWebUrl(href) ? href : '' };
    })
    .filter((logo) => logo.name);
};

// Outside the app (HTML and Markdown exports, the text of the page) logos
// are their names, each linking to its site when it has one.
const buildLogosDom = (block: {
  props: { logos: string; caption?: string };
}) => {
  const wrapper = document.createElement('p');
  wrapper.setAttribute('data-content-type', 'logos');
  const caption = (block.props.caption ?? '').trim();
  if (caption) {
    const strong = document.createElement('strong');
    strong.textContent = caption;
    wrapper.appendChild(strong);
    wrapper.appendChild(document.createElement('br'));
  }
  logosOf(block.props.logos).forEach((logo, index) => {
    if (index) {
      wrapper.appendChild(document.createTextNode(' · '));
    }
    if (logo.href) {
      const link = document.createElement('a');
      link.setAttribute('href', logo.href);
      link.textContent = logo.name;
      wrapper.appendChild(link);
    } else {
      wrapper.appendChild(document.createTextNode(logo.name));
    }
  });
  return wrapper;
};

export const LogosBlock = createBlockSpec(logosConfig, {
  render: (block) => ({ dom: buildLogosDom(block) }),
  toExternalHTML: (block) => ({ dom: buildLogosDom(block) }),
});
