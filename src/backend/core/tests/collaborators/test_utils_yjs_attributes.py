"""
Tests for the text of a page: what blocks keep in attributes (the JSON of
contact cards, captions) never spills raw into it (core.utils.yjs).
"""

import json

import pycrdt

from core.utils.yjs import yjs_to_text


def test_contact_cards_and_captions_text():
    """Who the contacts are and captions, not JSON nor contact details."""
    doc = pycrdt.Doc()
    fragment = doc.get("document-store", type=pycrdt.XmlFragment)
    group = fragment.children.append(pycrdt.XmlElement("blockGroup"))
    intro = group.children.append(pycrdt.XmlElement("blockContainer", {"id": "a"}))
    paragraph = intro.children.append(pycrdt.XmlElement("paragraph"))
    paragraph.children.append(pycrdt.XmlText("Contact us"))
    image = group.children.append(pycrdt.XmlElement("blockContainer", {"id": "i"}))
    image.children.append(
        pycrdt.XmlElement(
            "image",
            {"url": "/media/x.png", "name": 'a "b".png', "caption": 'The "calls"'},
        )
    )
    cards = group.children.append(pycrdt.XmlElement("blockContainer", {"id": "c"}))
    contacts = [
        {
            "name": "Ada Lovelace",
            "role": "Analyst",
            "organisation": 'Engines "Ltd"',
            "place": "",
            "phone": "+44 1",
            "email": "ada@example.com",
        }
    ]
    cards.children.append(
        pycrdt.XmlElement("contactCards", {"contacts": json.dumps(contacts)})
    )
    after = group.children.append(pycrdt.XmlElement("blockContainer", {"id": "z"}))
    last = after.children.append(pycrdt.XmlElement("paragraph"))
    last.children.append(pycrdt.XmlText("The end"))

    text = yjs_to_text(doc.get_update())
    assert "Contact us" in text
    assert "The end" in text
    assert "Ada Lovelace" in text
    assert 'Engines "Ltd"' in text
    assert 'The "calls"' in text
    assert '":"' not in text
    assert "ada@example.com" not in text
    assert "+44 1" not in text
    assert "/media/x.png" not in text
