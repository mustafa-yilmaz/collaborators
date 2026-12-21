"""
Collaborators: what link previews and search engines read of a public page.

The app is a single-page application: robots that don't run its JavaScript
(LinkedIn, WhatsApp, Slack, e-mail clients, most search engines) would only
see the site's name. The router sends them here instead (see
deploy/production/nginx/router.conf.template), and they get a small HTML
page with the page's title, its cover image and the start of its text, in
Open Graph and Twitter tags and as a heading and a paragraph. Only what
readers of the public link see goes into it.
"""

import re
import uuid
from html import escape

from django.core.cache import cache

import pycrdt

from core import block_visibility, choices, models
from core.services.yhub_services import YHubError, YHubService
from core.utils.yjs import yjs_to_text

FRAGMENT = "document-store"
SITE_NAME = "Collaborators"
SITE_DESCRIPTION = "Collaborators: pages, spaces and wikis written together, in Europe."
DESCRIPTION_LENGTH = 200
TEXT_LENGTH = 2000
CACHE_SECONDS = 300
# how many of the first blocks may hold the cover image
COVER_BLOCKS = 3
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
FILE_NAME = re.compile(r".+\.(png|jpe?g|gif|webp|svg|avif|bmp|tiff?)$", re.I)


def _top_blocks(fragment):
    """The first element of each top-level block: its content."""
    for group in fragment.children:
        if not isinstance(group, pycrdt.XmlElement):
            continue
        for container in group.children:
            if not isinstance(container, pycrdt.XmlElement):
                continue
            for content in container.children:
                if isinstance(content, pycrdt.XmlElement):
                    yield content
                    break


def _all_elements(node):
    """Every element under the node, nested blocks and columns included."""
    for child in node.children:
        if isinstance(child, pycrdt.XmlElement):
            yield child
            yield from _all_elements(child)


def _is_empty(element):
    """A block with no text and nothing else to show (an empty paragraph)."""
    return (
        element.tag == "paragraph" and not re.sub(r"<[^>]*>", "", str(element)).strip()
    )


def _safe_image_url(value):
    """An http(s) or site-relative address, or None."""
    value = (value or "").strip()
    if re.match(r"^https?://", value, re.I) or (
        value.startswith("/") and not value.startswith("//")
    ):
        return value
    return None


def cover(fragment):
    """
    The cover of the page: (address, description) of the picture set on its
    join button, else of an image among its first blocks; (None, "") if none.
    The same choice as the sign-up page's picture (features/page-signups).
    """
    for block in _all_elements(fragment):
        if block.tag == "joinButton":
            url = _safe_image_url(block.attributes.get("picture"))
            if url:
                return url, ""
    blocks = list(_top_blocks(fragment))
    shown = [block for block in blocks if not _is_empty(block)][:COVER_BLOCKS]
    for block in shown:
        if block.tag == "image":
            url = _safe_image_url(block.attributes.get("url"))
            if url:
                return url, image_description(block.attributes)
    return None, ""


def image_description(attributes):
    """
    What an image shows, for those who can't see it: its name, unless that
    is only the name of its file, else its caption.
    """
    name = str(attributes.get("name") or "").strip()
    if name and not FILE_NAME.fullmatch(name):
        return name
    return str(attributes.get("caption") or "").strip()


def _shorten(text, length):
    text = " ".join(text.split())
    if len(text) <= length:
        return text
    cut = text[:length].rsplit(" ", 1)[0]
    return f"{cut}…"


def find_page(address):
    """
    The page at /page/<address>/: by its id (a hyphenated UUID, as the
    publishing settings reserve them) or else its short address.
    """
    pages = models.Document.objects.filter(ancestors_deleted_at__isnull=True)
    if UUID.fullmatch(str(address)):
        return pages.filter(pk=uuid.UUID(str(address))).first()
    return pages.filter(short_address=str(address).lower()).first()


def _indexable(document):
    # pylint: disable=import-outside-toplevel
    from core.api.publishing import published_wiki  # noqa: PLC0415 - a cycle

    wiki = published_wiki(document)
    return document.allow_indexing or bool(wiki and wiki.allow_indexing)


def _content(document):
    """(cover address, cover description, text) of the public page."""
    key = f"link-preview:{document.pk}:{document.updated_at.timestamp()}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    try:
        update = YHubService().get_ydoc(document)
    except YHubError:
        update = None
    picture, description, text = None, "", ""
    if update:
        # the text comes from the same public copy as the cover: the stored
        # text of the page is refreshed later, after this version
        public = block_visibility.for_audience(update, block_visibility.PUBLIC)
        doc = pycrdt.Doc()
        doc.apply_update(public)
        picture, description = cover(doc.get(FRAGMENT, type=pycrdt.XmlFragment))
        text = yjs_to_text(public)
    result = (picture, description, text)
    cache.set(key, result, CACHE_SECONDS)
    return result


def _absolute(base, url):
    return url if re.match(r"^https?://", url, re.I) else f"{base}{url}"


def render(document, base, path):
    """The HTML robots get for /page/<…>/ (`base`: https://<host>)."""
    url = f"{base}{path}"
    public = (
        document is not None
        and document.computed_link_reach == choices.LinkReachChoices.PUBLIC
    )
    if not public:
        return _html(
            title=SITE_NAME,
            description=SITE_DESCRIPTION,
            url=url,
            robots="noindex",
        )
    picture, picture_text, text = _content(document)
    title = document.title or "Untitled page"
    return _html(
        title=title,
        description=_shorten(text, DESCRIPTION_LENGTH) or SITE_DESCRIPTION,
        url=url,
        robots="index, follow" if _indexable(document) else "noindex",
        picture=_absolute(base, picture) if picture else None,
        picture_text=picture_text or title,
        text=_shorten(text, TEXT_LENGTH),
    )


def _html(  # noqa: PLR0913
    *, title, description, url, robots, picture=None, picture_text="", text=""
):
    e = lambda value: escape(value, quote=True)
    full_title = title if title == SITE_NAME else f"{title} - {SITE_NAME}"
    tags = [
        f'<meta name="description" content="{e(description)}">',
        f'<meta name="robots" content="{e(robots)}">',
        f'<link rel="canonical" href="{e(url)}">',
        '<meta property="og:type" content="website">',
        f'<meta property="og:site_name" content="{SITE_NAME}">',
        f'<meta property="og:title" content="{e(title)}">',
        f'<meta property="og:description" content="{e(description)}">',
        f'<meta property="og:url" content="{e(url)}">',
        f'<meta name="twitter:title" content="{e(title)}">',
        f'<meta name="twitter:description" content="{e(description)}">',
    ]
    if picture:
        tags += [
            f'<meta property="og:image" content="{e(picture)}">',
            f'<meta property="og:image:alt" content="{e(picture_text)}">',
            '<meta name="twitter:card" content="summary_large_image">',
            f'<meta name="twitter:image" content="{e(picture)}">',
            f'<meta name="twitter:image:alt" content="{e(picture_text)}">',
        ]
    else:
        tags.append('<meta name="twitter:card" content="summary">')
    body = [f"<h1>{e(title)}</h1>"]
    if picture:
        body.append(f'<img src="{e(picture)}" alt="{e(picture_text)}">')
    if text:
        body.append(f"<p>{e(text)}</p>")
    body.append(f'<p><a href="{e(url)}">{e(title)}</a></p>')
    head = "\n".join(tags)
    main = "\n".join(body)
    return (
        "<!DOCTYPE html>\n"
        '<html lang="en">\n<head>\n<meta charset="utf-8">\n'
        f"<title>{e(full_title)}</title>\n{head}\n</head>\n"
        f"<body>\n<main>\n{main}\n</main>\n</body>\n</html>\n"
    )
