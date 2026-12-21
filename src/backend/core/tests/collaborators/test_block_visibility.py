"""
Tests for who sees each block of a page (core.block_visibility): the copies
made for each audience, the `visible-content` endpoint, and the content that
people who are not signed in read in other ways.
"""

import base64
from unittest import mock

from django.contrib.auth.models import AnonymousUser

import pycrdt
import pytest
from rest_framework.test import APIClient

from core import block_visibility, factories
from core.tasks import wiki as wiki_tasks

pytestmark = pytest.mark.django_db


def make_page(visibility=None, deleted=None):
    """
    A page in BlockNote's Yjs shape: one paragraph per block id, holding its id
    as text, a Loop table block (`table`, its table `T1`) and its settings.
    """
    doc = pycrdt.Doc()
    fragment = doc.get(block_visibility.FRAGMENT, type=pycrdt.XmlFragment)
    group = fragment.children.append(pycrdt.XmlElement("blockGroup"))
    for block_id in ["everyone", "members", "visitors", *(deleted or [])]:
        container = group.children.append(
            pycrdt.XmlElement("blockContainer", {"id": block_id})
        )
        paragraph = container.children.append(
            pycrdt.XmlElement("paragraph", {"textAlignment": "left"})
        )
        text = paragraph.children.append(pycrdt.XmlText())
        text.insert(0, f"text of {block_id} ")
        text.insert(len(text), "in bold", {"bold": {}})
        if block_id == "members":
            # a nested block goes with its parent
            nested_group = container.children.append(pycrdt.XmlElement("blockGroup"))
            nested = nested_group.children.append(
                pycrdt.XmlElement("blockContainer", {"id": "nested"})
            )
            nested_paragraph = nested.children.append(pycrdt.XmlElement("paragraph"))
            nested_paragraph.children.append(pycrdt.XmlText("nested secret"))
    table = group.children.append(pycrdt.XmlElement("blockContainer", {"id": "table"}))
    table.children.append(pycrdt.XmlElement("loopTable", {"tableId": "T1"}))

    tables = doc.get(block_visibility.LOOP_TABLES_KEY, type=pycrdt.Map)
    tables["T1"] = pycrdt.Map()
    tables["T1"]["rows"] = pycrdt.Array()
    tables["T1"]["rows"].append(pycrdt.Map({"cells": pycrdt.Map()}))
    tables["T1"]["rows"][0]["cells"]["c1"] = pycrdt.Text("table secret")
    doc.get(block_visibility.PAGE_SETTINGS_KEY, type=pycrdt.Map)["tableOfContents"] = (
        True
    )

    for block_id, value in (visibility or {}).items():
        doc.get(block_visibility.VISIBILITY_KEY, type=pycrdt.Map)[block_id] = value

    # blocks deleted since: their text must not travel in a copy
    for block_id in deleted or []:
        for index, child in enumerate(group.children):
            if dict(child.attributes).get("id") == block_id:
                del group.children[index]
                break
    return doc.get_update()


VISIBILITY = {
    "members": block_visibility.SIGNED_IN,
    "visitors": block_visibility.PUBLIC,
}


def read(update):
    """The XML and the maps of a Yjs update."""
    doc = pycrdt.Doc()
    doc.apply_update(update)
    return (
        str(doc.get(block_visibility.FRAGMENT, type=pycrdt.XmlFragment)),
        doc.get(block_visibility.LOOP_TABLES_KEY, type=pycrdt.Map).to_py(),
        doc.get(block_visibility.PAGE_SETTINGS_KEY, type=pycrdt.Map).to_py(),
    )


# -- The copies


def test_block_visibility_public_copy_leaves_out_signed_in_blocks():
    """No signed-in-only block, nor what it holds, is in the public copy."""
    update = block_visibility.filter_update(make_page(VISIBILITY), "public")

    xml, tables, settings = read(update)
    assert 'id="everyone"' in xml
    assert 'id="visitors"' in xml
    assert 'id="members"' not in xml
    assert "nested secret" not in xml
    # formatting is kept
    assert "<bold>in bold</bold>" in xml
    assert 'textAlignment="left"' in xml
    assert tables == {"T1": {"rows": [{"cells": {"c1": "table secret"}}]}}
    assert settings == {"tableOfContents": True}
    # nothing of it travels, not even deleted
    assert b"text of members" not in update
    assert b"nested secret" not in update


def test_block_visibility_signed_in_copy_leaves_out_public_blocks():
    """The signed-in copy (a preview) has no public-only block."""
    xml, _tables, _settings = read(
        block_visibility.filter_update(make_page(VISIBILITY), "signed-in")
    )
    assert 'id="members"' in xml
    assert "nested secret" in xml
    assert 'id="visitors"' not in xml


def test_block_visibility_loop_tables_go_with_their_block():
    """The data of a Loop table kept for signed-in people stays out too."""
    update = make_page({"table": block_visibility.SIGNED_IN})

    copy = block_visibility.filter_update(update, "public")
    xml, tables, _settings = read(copy)
    assert "loopTable" not in xml
    assert tables == {}
    assert b"table secret" not in copy


def test_block_visibility_copy_drops_deleted_content():
    """What was deleted from the page is not in a copy."""
    update = make_page(deleted=["gone"])

    copy = block_visibility.filter_update(update, "public")
    assert b"text of gone" not in copy
    assert 'id="gone"' not in read(copy)[0]


def test_block_visibility_for_audience_keeps_an_update_hiding_nothing():
    """Nothing to leave out: the update itself, else the copy."""
    update = make_page({"visitors": block_visibility.PUBLIC})

    assert block_visibility.for_audience(update, "public") is update
    assert block_visibility.for_audience(update, "signed-in") != update
    assert block_visibility.for_audience(b"", "public") == b""


def test_block_visibility_copy_keeps_non_ascii_text_in_order():
    """Accented text before a formatted run stays before it."""
    doc = pycrdt.Doc()
    fragment = doc.get(block_visibility.FRAGMENT, type=pycrdt.XmlFragment)
    paragraph = fragment.children.append(pycrdt.XmlElement("paragraph"))
    text = paragraph.children.append(pycrdt.XmlText())
    text.insert(0, "Çay é ")
    text.insert(len(text), "B", {"bold": {}})
    text.insert(len(text), " ğ")
    source = str(fragment)

    xml, _tables, _settings = read(
        block_visibility.filter_update(doc.get_update(), "public")
    )
    assert xml == source == "<paragraph>Çay é <bold>B</bold> ğ</paragraph>"


def test_block_visibility_copy_ends_each_runs_formatting():
    """
    Text after a formatted run keeps its own formatting: a table cell with
    one bold word is not copied all bold.
    """
    source = pycrdt.Doc().get("cell", type=pycrdt.Text)
    source.insert(0, "Bold plain italic")
    source.format(0, 4, {"bold": True})
    source.format(11, 17, {"italic": True})
    target = pycrdt.Doc().get("cell", type=pycrdt.Text)

    block_visibility._copy_text(source, target)

    assert (
        target.diff()
        == source.diff()
        == [
            ("Bold", {"bold": True}),
            (" plain ", None),
            ("italic", {"italic": True}),
        ]
    )


def test_block_visibility_copy_is_stable():
    """The same page gives the same copy, so pollers rebuild nothing."""
    update = make_page(VISIBILITY)
    assert block_visibility.filter_update(
        update, "public"
    ) == block_visibility.filter_update(update, "public")


def test_block_visibility_empty_page():
    """A page without content gives an empty copy."""
    xml, tables, settings = read(block_visibility.filter_update(None, "public"))
    assert (xml, tables, settings) == ("", {}, {})


# -- The live document


@pytest.mark.parametrize(
    "reach, role, signed_in, content_live",
    [
        ("public", "reader", False, False),
        ("public", "commenter", False, False),
        ("public", "editor", False, True),
        ("public", "reader", True, True),
        ("authenticated", "reader", True, True),
        ("restricted", "reader", False, False),
    ],
)
def test_block_visibility_content_live_ability(reach, role, signed_in, content_live):
    """Who is not signed in gets no live document, unless they may edit it."""
    document = factories.DocumentFactory(link_reach=reach, link_role=role)
    user = factories.UserFactory() if signed_in else AnonymousUser()

    assert document.get_abilities(user)["content_live"] is content_live


# -- The visible-content endpoint


@pytest.fixture(name="collaboration_server")
def collaboration_server_fixture():
    """The collaboration server holds the page made above."""
    with mock.patch("core.api.viewsets.YHubService") as service:
        service.return_value.get_ydoc.return_value = make_page(VISIBILITY)
        yield service


def visible_xml(response):
    """The XML of the copy an endpoint answered."""
    assert response.status_code == 200
    return read(base64.b64decode(response.json()["content"]))[0]


def test_block_visibility_endpoint_anonymous_gets_the_public_copy(
    collaboration_server,
):
    """Not signed in: the public copy, whatever audience is asked for."""
    document = factories.DocumentFactory(link_reach="public", link_role="reader")

    for query in ["", "?audience=signed-in"]:
        response = APIClient().get(
            f"/api/v1.0/documents/{document.id}/visible-content/{query}"
        )
        assert response.json()["audience"] == "public"
        xml = visible_xml(response)
        assert 'id="members"' not in xml
        assert 'id="visitors"' in xml
    # read once, then from the cache
    assert collaboration_server.return_value.get_ydoc.call_count == 1


def test_block_visibility_endpoint_signed_in_preview(collaboration_server):
    """Signed in: their own copy, or the public one to preview it."""
    user = factories.UserFactory()
    document = factories.DocumentFactory(users=[(user, "editor")])
    client = APIClient()
    client.force_login(user)

    xml = visible_xml(client.get(f"/api/v1.0/documents/{document.id}/visible-content/"))
    assert 'id="members"' in xml
    assert 'id="visitors"' not in xml

    xml = visible_xml(
        client.get(
            f"/api/v1.0/documents/{document.id}/visible-content/?audience=public"
        )
    )
    assert 'id="members"' not in xml
    assert 'id="visitors"' in xml

    response = client.get(
        f"/api/v1.0/documents/{document.id}/visible-content/?audience=nobody"
    )
    assert response.status_code == 400
    assert collaboration_server.called


def test_block_visibility_endpoint_needs_read_access(collaboration_server):
    """A page one may not read gives nothing."""
    document = factories.DocumentFactory(link_reach="restricted")

    response = APIClient().get(f"/api/v1.0/documents/{document.id}/visible-content/")
    assert response.status_code == 401
    collaboration_server.return_value.get_ydoc.assert_not_called()


# -- Other ways of reading a page


@mock.patch("core.services.converter_services.YdocConverter.convert")
def test_block_visibility_formatted_content_for_anonymous(
    convert, collaboration_server
):
    """The formatted content of a public page holds no signed-in-only block."""
    convert.return_value = {"some": "data"}
    document = factories.DocumentFactory(link_reach="public", link_role="reader")

    response = APIClient().get(f"/api/v1.0/documents/{document.id}/formatted-content/")

    assert response.status_code == 200
    converted = convert.call_args.args[0]
    assert 'id="members"' not in read(converted)[0]
    assert collaboration_server.called


def test_block_visibility_wiki_text_holds_no_signed_in_block():
    """The text searched in a published wiki leaves those blocks out."""
    document = factories.DocumentFactory()
    with mock.patch.object(
        wiki_tasks.YHubService, "get_ydoc", return_value=make_page(VISIBILITY)
    ):
        text = wiki_tasks.refresh_text(document)

    assert "text of everyone" in text
    assert "text of visitors" in text
    assert "text of members" not in text
    assert "nested secret" not in text
