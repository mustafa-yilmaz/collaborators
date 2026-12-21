"""The names of the logos of a logos block, and the few words on who each
is of, are part of a page's text."""

import json

import pycrdt

from core.utils.yjs import yjs_to_text


def make_update(logos):
    """A document with a paragraph and a logos block, as the editor writes it."""
    doc = pycrdt.Doc()
    fragment = doc.get("document-store", type=pycrdt.XmlFragment)
    fragment.children.append(
        pycrdt.XmlElement("paragraph", {}, [pycrdt.XmlText("Our partners")])
    )
    fragment.children.append(
        pycrdt.XmlElement(
            "blockContainer",
            {"id": "b1"},
            [pycrdt.XmlElement("logos", {"logos": logos, "display": "scroll"})],
        )
    )
    return doc.get_update()


def test_utils_yjs_to_text_includes_logo_names():
    """Each named logo is searchable, by its name and its few words."""
    logos = json.dumps(
        [
            {"src": "https://cdn.example.org/a.svg", "name": "Acme Corp", "href": ""},
            {"src": "https://cdn.example.org/b.svg", "name": " ", "href": ""},
            {
                "src": "https://cdn.example.org/c.svg",
                "name": 'Globex "&> Co',
                "href": "https://globex.example.org",
                "about": " Makers of everything ",
            },
        ]
    )

    text = yjs_to_text(make_update(logos))

    # nothing of the JSON (addresses, keys) leaks into the text
    assert text == 'Our partners Acme Corp Globex "&> Co Makers of everything'


def test_utils_yjs_to_text_ignores_broken_logos():
    """A logos block whose JSON is broken adds nothing."""
    assert yjs_to_text(make_update("not json")) == "Our partners"
    assert yjs_to_text(make_update('{"name": "x"}')) == "Our partners"


def test_utils_yjs_to_text_includes_logos_title():
    """The title shown above the logos is searchable too, and a quote or an
    ampersand in it (written out unescaped) loses nothing that follows."""
    doc = pycrdt.Doc()
    fragment = doc.get("document-store", type=pycrdt.XmlFragment)
    logos = json.dumps([{"src": "https://cdn.example.org/a.svg", "name": "Acme"}])
    caption = ' Our "trusted" & partners '
    fragment.children.append(
        pycrdt.XmlElement(
            "blockGroup",
            {},
            [
                pycrdt.XmlElement(
                    "blockContainer",
                    {"id": "b1"},
                    [pycrdt.XmlElement("logos", {"logos": logos, "caption": caption})],
                ),
                pycrdt.XmlElement(
                    "blockContainer",
                    {"id": "b2"},
                    [
                        pycrdt.XmlElement(
                            "paragraph", {}, [pycrdt.XmlText("After the logos")]
                        )
                    ],
                ),
            ],
        )
    )

    text = yjs_to_text(doc.get_update())

    assert text == 'After the logos Our "trusted" & partners Acme'
