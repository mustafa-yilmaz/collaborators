"""
Tests for short addresses of pages: /page/<address>/, chosen in the share
dialog's publishing settings, next to the page's own /page/<id>/.
"""

import pytest
from rest_framework.test import APIClient

from core import factories, models
from core.choices import PublishingPolicyChoices, WorkspaceRoleChoices

pytestmark = pytest.mark.django_db


def client_for(user=None):
    """An API client, logged in as the user if one is given."""
    client = APIClient()
    if user:
        client.force_login(user)
    return client


def set_address(user, document, address):
    """Set the page's short address as the user."""
    return client_for(user).put(
        f"/api/v1.0/documents/{document.id}/publication/",
        {"short_address": address},
        format="json",
    )


def test_set_short_address_and_resolve_it_signed_out():
    """The address is tidied up, shown, and leads anyone to the page."""
    owner = factories.UserFactory()
    page = factories.DocumentFactory(users=[(owner, "owner")], link_reach="public")

    response = set_address(owner, page, "  Our Team Handbook! ")
    assert response.status_code == 200
    assert response.json()["short_address"] == "our-team-handbook"
    page.refresh_from_db()
    assert page.short_address == "our-team-handbook"

    response = client_for().get("/api/v1.0/page-addresses/our-team-handbook/")
    assert response.status_code == 200
    assert response.json() == {"id": str(page.id)}

    # the page's own address keeps working
    assert client_for().get(f"/api/v1.0/documents/{page.id}/").status_code == 200


def test_short_address_turns_underscores_into_dashes():
    """Underscores, which the page route doesn't take, become dashes."""
    owner = factories.UserFactory()
    page = factories.DocumentFactory(users=[(owner, "owner")])

    response = set_address(owner, page, "team_handbook")
    assert response.json()["short_address"] == "team-handbook"


def test_clear_short_address():
    """An empty address removes it; the address no longer leads anywhere."""
    owner = factories.UserFactory()
    page = factories.DocumentFactory(users=[(owner, "owner")], short_address="handbook")

    response = set_address(owner, page, "")
    assert response.status_code == 200
    assert response.json()["short_address"] is None
    assert client_for().get("/api/v1.0/page-addresses/handbook/").status_code == 404


def test_short_address_unique_and_not_reserved():
    """Two pages can't share an address, nor take the app's own routes."""
    owner = factories.UserFactory()
    factories.DocumentFactory(short_address="handbook")
    page = factories.DocumentFactory(users=[(owner, "owner")])

    response = set_address(owner, page, "Handbook")
    assert response.status_code == 400
    assert "taken" in response.json()["short_address"][0]

    for reserved in ("new", str(page.id), "!!!"):
        response = set_address(owner, page, reserved)
        assert response.status_code == 400, reserved

    # its own address again is fine
    page.short_address = "mine"
    page.save()
    assert set_address(owner, page, "mine").status_code == 200


def test_short_address_needs_page_managers():
    """Editors who don't manage the page's link can't choose its address."""
    owner = factories.UserFactory()
    editor = factories.UserFactory()
    page = factories.DocumentFactory(users=[(owner, "owner"), (editor, "editor")])

    assert set_address(editor, page, "handbook").status_code == 403
    assert set_address(factories.UserFactory(), page, "x").status_code == 403


def test_short_address_follows_the_publishing_policy():
    """A workspace letting only its administrators publish applies here too."""
    owner = factories.UserFactory()
    space = factories.DocumentFactory(users=[(owner, "owner")], kind="space")
    page = factories.DocumentFactory(parent=space)
    workspace = models.Workspace.objects.create(
        name="Acme", publishing_policy=PublishingPolicyChoices.WORKSPACE_ADMINS
    )
    models.WorkspaceAccess.objects.create(
        workspace=workspace, user=owner, role=WorkspaceRoleChoices.MEMBER
    )
    models.SpaceWorkspaceLink.objects.create(
        space=space, workspace=workspace, is_home=True
    )

    assert set_address(owner, page, "handbook").status_code == 403
    # removing one stays possible
    assert set_address(owner, page, "").status_code == 200


def test_spaces_have_no_short_address():
    """Spaces have wikis for that."""
    owner = factories.UserFactory()
    space = factories.DocumentFactory(users=[(owner, "owner")], kind="space")

    assert set_address(owner, space, "handbook").status_code == 400


def test_resolve_unknown_or_deleted_page():
    """An unknown address, or a page in the trash, leads nowhere."""
    page = factories.DocumentFactory(short_address="old-news")
    page.soft_delete()

    assert client_for().get("/api/v1.0/page-addresses/old-news/").status_code == 404
    assert client_for().get("/api/v1.0/page-addresses/nothing/").status_code == 404


def test_resolve_restricted_page_still_checks_access():
    """The address gives the page's id only; reading it still needs access."""
    page = factories.DocumentFactory(short_address="board", link_reach="restricted")

    response = client_for().get("/api/v1.0/page-addresses/board/")
    assert response.json() == {"id": str(page.id)}
    assert client_for().get(f"/api/v1.0/documents/{page.id}/").status_code == 401
