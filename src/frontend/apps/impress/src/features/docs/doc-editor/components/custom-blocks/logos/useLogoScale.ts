import { useCallback, useState } from 'react';

import { logoScale } from './model';

/** The scale of each image already seen, for its copies not to flicker */
const known = new Map<string, number>();

/**
 * Collaborators: the scale at which a logo is drawn for it to look as big
 * as the others (see logoScale), read from its image once loaded.
 */
export const useLogoScale = (src: string) => {
  const [scale, setScale] = useState(() => known.get(src) ?? 1);

  const read = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image?.complete || !image.naturalWidth) {
        return;
      }
      const next = logoScale(image.naturalWidth, image.naturalHeight);
      known.set(src, next);
      setScale(next);
    },
    [src],
  );

  return {
    scale,
    /** For the image: reads its shape if it is already loaded */
    ref: read,
    onLoad: (event: React.SyntheticEvent<HTMLImageElement>) =>
      read(event.currentTarget),
  };
};
