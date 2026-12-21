"""
Collaborators: who sees each block of a page.

Any block of a page can be shown to everyone (the default), only to people
who open the page through its public link without signing in ("public"), or
only to people who are signed in ("signed-in"). The choice is kept with the
content, in the page's Yjs document, under the `block-visibility` map (block
id -> "public" | "signed-in"); see the frontend's
`features/docs/doc-editor/components/BlockVisibility/`.

Signed-in-only blocks must never reach someone who is not signed in. Those
visitors are therefore not given the live document by the collaboration server
(the `content_live` ability, see `Document.get_abilities`) but a copy made
here, with the blocks they may not see left out. The copy is a new document,
built element by element, so nothing of what was left out survives in it, not
even as deleted content.

Blocks shown only through the public link are public anyway: they are left out
of the signed-in copy (the preview), and hidden by the browser in the live page.
"""

import pycrdt

FRAGMENT = "document-store"
VISIBILITY_KEY = "block-visibility"
LOOP_TABLES_KEY = "loop-tables"
PAGE_SETTINGS_KEY = "collaborators-page"

PUBLIC = "public"
SIGNED_IN = "signed-in"
AUDIENCES = (PUBLIC, SIGNED_IN)

# the Yjs client the copies are written by, see `filter_update`
COPY_CLIENT_ID = 1


def audience_of(user):
    """The audience a user belongs to: signed in or not."""
    return SIGNED_IN if user.is_authenticated else PUBLIC


def hidden_from(audience):
    """The visibility values of the blocks an audience may not see."""
    return SIGNED_IN if audience == PUBLIC else PUBLIC


def _visibilities(doc):
    """The block id -> visibility map of a document, as plain values."""
    visibility = doc.get(VISIBILITY_KEY, type=pycrdt.Map)
    return {
        str(block_id): value
        for block_id, value in visibility.items()
        if value in AUDIENCES
    }


def _copy_text(source, target):
    """
    Copy a (Xml)Text with its formatting and embeds. Each run goes at the end
    of the target, measured in the target's own units (pycrdt counts UTF-8
    bytes, not Python characters).
    """
    previous = {}
    for content, run_attrs in source.diff():
        attrs = run_attrs or {}
        # inserted text takes on the formatting before it: what the previous
        # run had and this one hasn't is ended explicitly
        run = {**{name: None for name in previous if name not in attrs}, **attrs}
        if isinstance(content, str):
            target.insert(len(target), content, run or None)
        else:
            target.insert_embed(len(target), _plain(content), run or None)
        previous = attrs


def _plain(value):
    """A plain copy of a value that is not a shared type."""
    if isinstance(value, dict):
        return {key: _plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(item) for item in value]
    return value


def _new_shared(value):
    """An empty shared type of the same kind as `value`, or None."""
    if isinstance(value, pycrdt.Map):
        return pycrdt.Map()
    if isinstance(value, pycrdt.Array):
        return pycrdt.Array()
    if isinstance(value, pycrdt.Text):
        return pycrdt.Text()
    return None


def _fill(source, target):
    """Copy the content of a shared Map, Array or Text into an empty one."""
    if isinstance(source, pycrdt.Text):
        _copy_text(source, target)
        return
    if isinstance(source, pycrdt.Map):
        for key, value in source.items():
            shared = _new_shared(value)
            if shared is None:
                target[key] = _plain(value)
            else:
                target[key] = shared
                _fill(value, target[key])
        return
    for value in source:
        shared = _new_shared(value)
        if shared is None:
            target.append(_plain(value))
        else:
            target.append(shared)
            _fill(value, target[len(target) - 1])


def _copy_xml_children(source, target, hidden_ids, kept_tables):
    """Copy the children of an XML node, leaving out the hidden blocks."""
    for child in source.children:
        if isinstance(child, pycrdt.XmlText):
            text = target.children.append(pycrdt.XmlText())
            _copy_text(child, text)
            continue
        attributes = dict(child.attributes)
        if attributes.get("id") in hidden_ids:
            continue
        if child.tag == "loopTable" and attributes.get("tableId"):
            kept_tables.add(attributes["tableId"])
        element = target.children.append(
            pycrdt.XmlElement(
                child.tag,
                {key: _plain(value) for key, value in attributes.items()},
            )
        )
        _copy_xml_children(child, element, hidden_ids, kept_tables)


def filter_update(update, audience):
    """
    The Yjs update of a copy of a document holding only what `audience` may
    see: its blocks (with what they hold), the Loop tables of those blocks and
    the page's settings. Nothing else of the document is copied: comments are
    not shown to these readers and the history is not theirs.
    """
    source = pycrdt.Doc()
    if update:
        source.apply_update(update)
    hidden_value = hidden_from(audience)
    hidden_ids = {
        block_id
        for block_id, value in _visibilities(source).items()
        if value == hidden_value
    }

    # always the same author: the same page gives the same copy, byte for
    # byte, so readers polling it rebuild nothing while it is unchanged
    target = pycrdt.Doc(client_id=COPY_CLIENT_ID)
    fragment = target.get(FRAGMENT, type=pycrdt.XmlFragment)
    kept_tables = set()
    _copy_xml_children(
        source.get(FRAGMENT, type=pycrdt.XmlFragment),
        fragment,
        hidden_ids,
        kept_tables,
    )

    tables = source.get(LOOP_TABLES_KEY, type=pycrdt.Map)
    target_tables = target.get(LOOP_TABLES_KEY, type=pycrdt.Map)
    for table_id, table in tables.items():
        if table_id in kept_tables and isinstance(table, pycrdt.Map):
            target_tables[table_id] = pycrdt.Map()
            _fill(table, target_tables[table_id])

    settings = source.get(PAGE_SETTINGS_KEY, type=pycrdt.Map)
    _fill(settings, target.get(PAGE_SETTINGS_KEY, type=pycrdt.Map))

    return target.get_update()


def hides_blocks_from(update, audience):
    """Whether some block of the document is not shown to `audience`."""
    if not update:
        return False
    doc = pycrdt.Doc()
    doc.apply_update(update)
    return hidden_from(audience) in _visibilities(doc).values()


def for_audience(update, audience):
    """
    The update itself when it hides nothing from `audience`, else the filtered
    copy. Only for what reads the live content of the update (a conversion,
    its text): an update keeps what was deleted from the page, so one that is
    handed over as it is always goes through `filter_update`.
    """
    if hides_blocks_from(update, audience):
        return filter_update(update, audience)
    return update
