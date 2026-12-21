"""
Tests for link previews: robots that don't run the app's JavaScript get the
title, cover image and text of a public page (core.link_preview).
"""

from unittest import mock

from django.core.cache import cache

import pycrdt
import pytest
from rest_framework.test import APIClient

from core import factories, link_preview

pytestmark = pytest.mark.django_db


def page_update(blocks, visibility=None):
    """A page in BlockNote's Yjs shape, from (id, tag, attributes, text)."""
    doc = pycrdt.Doc()
    fragment = doc.get("document-store", type=pycrdt.XmlFragment)
    group = fragment.children.append(pycrdt.XmlElement("blockGroup"))
    for block_id, tag, attributes, text in blocks:
        container = group.children.append(
            pycrdt.XmlElement("blockContainer", {"id": block_id})
        )
        element = container.children.append(pycrdt.XmlElement(tag, attributes))
        if text:
            element.children.append(pycrdt.XmlText(text))
    for block_id, value in (visibility or {}).items():
        doc.get("block-visibility", type=pycrdt.Map)[block_id] = value
    return doc.get_update()


COVER = "/media/p/attachments/cover.png"


def get_preview(address, update):
    """The preview of /page/<address>/, the collaboration server mocked."""
    cache.clear()
    with mock.patch.object(link_preview.YHubService, "get_ydoc", return_value=update):
        return APIClient().get(
            f"/api/v1.0/link-preview/page/{address}/", HTTP_HOST="example.org"
        )


def test_public_page_preview():
    """Title, description, cover and text of a public page, escaped."""
    page = factories.DocumentFactory(
        link_reach="public",
        title="2027 Calls <by> ER",
        text_content="stale text",
        short_address="calls",
    )
    update = page_update(
        [
            ("b1", "paragraph", {}, ""),
            ("b2", "image", {"url": COVER, "name": "Your text.png"}, ""),
            ("b3", "paragraph", {}, "Calls of Europe's Rail. " * 20),
            ("b4", "paragraph", {}, "members only"),
        ],
        visibility={"b4": "signed-in"},
    )

    response = get_preview(page.id, update)
    assert response.status_code == 200
    assert response["Content-Type"].startswith("text/html")
    html = response.content.decode()
    assert "<title>2027 Calls &lt;by&gt; ER - Collaborators</title>" in html
    assert '<meta property="og:title" content="2027 Calls &lt;by&gt; ER">' in html
    assert (
        '<meta property="og:image" '
        'content="https://example.org/media/p/attachments/cover.png">'
    ) in html
    # a file's name doesn't describe the picture: the title does
    assert '<meta property="og:image:alt" content="2027 Calls &lt;by&gt; ER">' in html
    assert '<meta name="twitter:card" content="summary_large_image">' in html
    assert "<h1>2027 Calls &lt;by&gt; ER</h1>" in html
    assert "Calls of Europe&#x27;s Rail." in html
    # the text of this version, without what only members see
    assert "stale text" not in html
    assert "members only" not in html
    assert f"https://example.org/page/{page.id}/" in html
    assert '<meta name="robots" content="noindex">' in html

    # by its short address too
    assert get_preview("calls", update).content.decode().count('og:image"') == 1


def test_preview_indexable_and_described_cover():
    """An image's own description is kept; an indexed page says so."""
    page = factories.DocumentFactory(link_reach="public", allow_indexing=True)
    update = page_update([("b1", "image", {"url": COVER, "name": "ER 2027 calls"}, "")])
    html = get_preview(page.id, update).content.decode()
    assert '<meta property="og:image:alt" content="ER 2027 calls">' in html
    assert '<meta name="robots" content="index, follow">' in html


def test_preview_join_button_picture_and_hidden_blocks():
    """The join button's picture comes first; signed-in-only images never."""
    page = factories.DocumentFactory(link_reach="public")
    update = page_update(
        [
            ("b1", "image", {"url": "/media/p/attachments/secret.png"}, ""),
            ("b2", "joinButton", {"picture": "https://cdn.example/join.png"}, ""),
        ],
        visibility={"b1": "signed-in"},
    )
    html = get_preview(page.id, update).content.decode()
    assert "https://cdn.example/join.png" in html
    assert "secret.png" not in html

    update = page_update(
        [("b1", "image", {"url": "/media/p/attachments/secret.png"}, "")],
        visibility={"b1": "signed-in"},
    )
    html = get_preview(page.id, update).content.decode()
    assert "og:image" not in html
    assert '<meta name="twitter:card" content="summary">' in html


def test_preview_of_a_private_or_missing_page_tells_nothing():
    """Only the site's name, and no indexing."""
    page = factories.DocumentFactory(
        link_reach="restricted", title="Secret plans", text_content="secret"
    )
    for address in (page.id, "no-such-page"):
        html = get_preview(address, b"").content.decode()
        assert "<title>Collaborators</title>" in html
        assert "Secret" not in html and "secret" not in html
        assert '<meta name="robots" content="noindex">' in html


def test_preview_join_button_in_a_column():
    """A join button's picture counts wherever the button stands."""
    page = factories.DocumentFactory(link_reach="public")
    doc = pycrdt.Doc()
    fragment = doc.get("document-store", type=pycrdt.XmlFragment)
    group = fragment.children.append(pycrdt.XmlElement("blockGroup"))
    image = group.children.append(pycrdt.XmlElement("blockContainer", {"id": "i"}))
    image.children.append(pycrdt.XmlElement("image", {"url": COVER}))
    columns = group.children.append(pycrdt.XmlElement("blockContainer", {"id": "cols"}))
    column_list = columns.children.append(pycrdt.XmlElement("columnList"))
    column = column_list.children.append(pycrdt.XmlElement("column"))
    button = column.children.append(pycrdt.XmlElement("blockContainer", {"id": "j"}))
    button.children.append(
        pycrdt.XmlElement("joinButton", {"picture": "https://cdn.example/j.png"})
    )
    html = get_preview(page.id, doc.get_update()).content.decode()
    assert "https://cdn.example/j.png" in html
    assert "cover.png" not in html


def test_short_address_of_32_hex_characters():
    """A short address that reads as an undashed id is still a short address."""
    address = "0123456789abcdef0123456789abcdef"
    page = factories.DocumentFactory(
        link_reach="public", title="Hex page", short_address=address
    )
    html = get_preview(address, b"").content.decode()
    assert "<h1>Hex page</h1>" in html
    assert link_preview.find_page(str(page.id)) == page


def test_unsafe_cover_addresses_are_left_out():
    """Only http(s) and site addresses become the cover."""
    page = factories.DocumentFactory(link_reach="public")
    update = page_update([("b1", "image", {"url": "javascript:alert(1)"}, "")])
    assert "og:image" not in get_preview(page.id, update).content.decode()
