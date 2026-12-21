import { createImageBlockConfig, imageParse } from '@blocknote/core';
import {
  ImageBlock,
  ImageToExternalHTML,
  createReactBlockSpec,
} from '@blocknote/react';
import { ComponentProps, MouseEvent } from 'react';

import { useConfig } from '@/core';
import { useDocStore } from '@/features/docs/doc-management/stores/useDocStore';
import { appUrl } from '@/features/publishing/utils';

import { imageDescription, imageLinkTarget } from './model';

const imageConfig = createImageBlockConfig({});

/**
 * Collaborators: BlockNote's image block, with a link. `link` is empty (no
 * link), "join" (the page's sign-up / sign-in screen, as the join button) or
 * an address. Readers open it by clicking the image; editors set it from the
 * image's toolbar, and clicking the image while editing only selects it.
 */
export const linkedImageConfig = {
  ...imageConfig,
  propSchema: {
    ...imageConfig.propSchema,
    link: { default: '' as const },
  },
} as const;

type ImageRenderProps = ComponentProps<typeof ImageBlock>;

const LinkedImage = (given: ImageRenderProps) => {
  // the image's description, not its file's name, for screen readers
  // (BlockNote reads the alternative text from `name`)
  const props = {
    ...given,
    block: {
      ...given.block,
      props: {
        ...given.block.props,
        name: imageDescription(
          given.block.props.name,
          given.block.props.caption,
        ),
      },
    },
  } as ImageRenderProps;
  const { data: config } = useConfig();
  const doc = useDocStore((state) => state.currentDoc);
  const link = (props.block.props as { link?: string }).link;
  const target = imageLinkTarget(link, doc?.id);

  if (!target) {
    return <ImageBlock {...props} />;
  }

  const href = target.external ? target.href : appUrl(target.href, config);
  return (
    <a
      className="bn-image-link"
      href={href}
      data-testid="image-link"
      aria-label={props.block.props.name || href}
      {...(target.external
        ? { target: '_blank', rel: 'noopener noreferrer' }
        : {})}
      onClick={(event: MouseEvent) => {
        // while editing, a click selects the image: it does not follow
        if (props.editor.isEditable) {
          event.preventDefault();
          return;
        }
        event.stopPropagation();
      }}
      style={{ display: 'contents' }}
    >
      <ImageBlock {...props} />
    </a>
  );
};

export const LinkedImageBlock = createReactBlockSpec(linkedImageConfig, {
  meta: {
    fileBlockAccept: ['image/*'],
  },
  render: (props) => <LinkedImage {...(props as ImageRenderProps)} />,
  parse: imageParse(),
  toExternalHTML: (props) => (
    <ImageToExternalHTML
      {...(props as ComponentProps<typeof ImageToExternalHTML>)}
    />
  ),
  runsBefore: ['file'],
});
