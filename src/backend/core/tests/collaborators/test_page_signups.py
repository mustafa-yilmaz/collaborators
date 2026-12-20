"""Collaborators: joining a page from its public link (core.page_signups)."""

from types import SimpleNamespace

from django.core import mail

import pytest
from rest_framework.test import APIClient

from core import factories, models, page_signups, registrations

pytestmark = pytest.mark.django_db


@pytest.fixture(name="approval")
def fixture_approval(settings):
    """Registrations need approval."""
    settings.COLLABORATORS_SIGNUP_APPROVAL = True
    settings.COLLABORATORS_PLATFORM_ADMIN_EMAILS = []
    return settings


def _client(user=None):
    client = APIClient()
    if user is not None:
        client.force_login(user)
    return client


def _space_in_workspace(manager):
    """A public page in a space, in a workspace; `manager` owns all three."""
    workspace = models.Workspace.objects.create(name="Acme")
    models.WorkspaceAccess.objects.create(
        workspace=workspace, user=manager, role="owner"
    )
    space = factories.DocumentFactory(
        kind="space", title="Engineering", users=[(manager, "owner")]
    )
    models.SpaceWorkspaceLink.objects.create(
        space=space, workspace=workspace, is_home=True
    )
    page = factories.DocumentFactory(
        parent=space, title="Roadmap", link_reach="public", link_role="reader"
    )
    return workspace, space, page


def _join_cookie(page):
    return SimpleNamespace(COOKIES={page_signups.COOKIE: str(page.id)})


def test_the_join_screen_shows_public_pages_only():
    """Signed out, a public page is described; a private one is not found."""
    public = factories.DocumentFactory(title="Open", link_reach="public")
    private = factories.DocumentFactory(title="Closed", link_reach="restricted")

    response = _client().get(f"/api/v1.0/documents/{public.id}/public-join/")
    assert response.status_code == 200
    assert response.json() == {
        "id": str(public.id),
        "title": "Open",
        "kind": "page",
        "has_logo": False,
        "status": None,
    }
    response = _client().get(f"/api/v1.0/documents/{private.id}/public-join/")
    assert response.status_code == 404
    assert (
        _client(factories.UserFactory())
        .post(f"/api/v1.0/documents/{private.id}/public-join/")
        .status_code
        == 404
    )


def test_asking_needs_signing_in():
    """Signed out, nobody asks."""
    page = factories.DocumentFactory(link_reach="public")
    response = _client().post(f"/api/v1.0/documents/{page.id}/public-join/")
    assert response.status_code == 401
    assert not models.DocumentAskForAccess.objects.exists()


@pytest.mark.usefixtures("approval")
def test_a_newcomer_from_a_public_page_waits_for_its_managers():
    """
    The page's managers (also through the space above it, or a group) are
    told, by email and in their inbox; the platform managers are not.
    """
    platform_manager = factories.UserFactory(platform_role="manager")
    owner = factories.UserFactory(full_name="Olga Owner")
    _workspace, space, page = _space_in_workspace(owner)
    group_admin = factories.UserFactory()
    group = models.Group.objects.create(workspace=_workspace, name="Leads")
    models.GroupMembership.objects.create(group=group, user=group_admin)
    models.User.refresh_teams(group_admin.id)
    factories.TeamDocumentAccessFactory(
        document=page, team=group.team, role="administrator"
    )
    editor = factories.UserFactory()
    factories.UserDocumentAccessFactory(document=space, user=editor, role="editor")
    newcomer = factories.UserFactory(full_name="Nina New")

    registrations.check_sign_in(newcomer, True, page_signups.asker(_join_cookie(page)))

    newcomer.refresh_from_db()
    assert newcomer.registration_status == registrations.PENDING
    request = models.DocumentAskForAccess.objects.get(user=newcomer)
    assert request.document == page
    assert request.from_public_link
    assert set(
        models.Notification.objects.filter(
            kind=models.Notification.KIND_PAGE_REQUEST
        ).values_list("recipient_id", flat=True)
    ) == {owner.id, group_admin.id}
    assert not models.Notification.objects.filter(recipient=platform_manager).exists()
    recipients = sorted(message.to[0] for message in mail.outbox)
    assert recipients == sorted([owner.email, group_admin.email, newcomer.email])
    to_owner = next(m for m in mail.outbox if m.to == [owner.email])
    assert to_owner.subject == "New request to join a page"
    assert "Nina New" in to_owner.body
    assert "“Roadmap”" in to_owner.body
    assert "signed up to Collaborators from the public link" in to_owner.body
    assert f"/page/{page.id}/?share=requests" in to_owner.body

    # Waiting, they see which page decides, and may still call the join screen
    client = _client(newcomer)
    me = client.get("/api/v1.0/users/me/").json()
    assert me["pending_page"] == {"id": str(page.id), "title": "Roadmap"}
    response = client.get(f"/api/v1.0/documents/{page.id}/public-join/")
    assert response.json()["status"] == "pending"


@pytest.mark.usefixtures("approval")
def test_without_a_public_page_the_platform_managers_decide():
    """A cookie naming a private page changes nothing."""
    platform_manager = factories.UserFactory(platform_role="manager")
    page = factories.DocumentFactory(link_reach="restricted")
    newcomer = factories.UserFactory()

    registrations.check_sign_in(newcomer, True, page_signups.asker(_join_cookie(page)))

    assert models.Notification.objects.get(recipient=platform_manager).kind == (
        models.Notification.KIND_SIGNUP
    )
    assert not models.DocumentAskForAccess.objects.exists()


@pytest.mark.usefixtures("approval")
def test_approving_lets_the_newcomer_in_page_space_and_workspace():
    """One approval: the platform, the page (with the role), space, workspace."""
    owner = factories.UserFactory()
    workspace, space, page = _space_in_workspace(owner)
    newcomer = factories.UserFactory()
    registrations.check_sign_in(newcomer, True, page_signups.asker(_join_cookie(page)))
    request = models.DocumentAskForAccess.objects.get(user=newcomer)
    mail.outbox.clear()

    response = _client(owner).post(
        f"/api/v1.0/documents/{page.id}/ask-for-access/{request.id}/accept/",
        {"role": "editor"},
        format="json",
    )

    assert response.status_code == 204
    newcomer.refresh_from_db()
    assert newcomer.registration_status == registrations.APPROVED
    assert page.accesses.get(user=newcomer).role == "editor"
    assert space.accesses.get(user=newcomer).role == "reader"
    assert workspace.accesses.get(user=newcomer).role == "member"
    assert not models.DocumentAskForAccess.objects.exists()
    assert not models.Notification.objects.filter(
        kind=models.Notification.KIND_PAGE_REQUEST
    ).exists()
    assert mail.outbox[0].to == [newcomer.email]
    assert "member of the page “Roadmap”" in mail.outbox[0].body


def test_a_page_manager_alone_only_asks_for_the_space_and_workspace():
    """
    Approved by a manager of the page who administers neither the space nor
    the workspace: the person asks their administrators instead.
    """
    owner = factories.UserFactory()
    workspace, space, page = _space_in_workspace(owner)
    page_admin = factories.UserFactory()
    factories.UserDocumentAccessFactory(
        document=page, user=page_admin, role="administrator"
    )
    member = factories.UserFactory()
    _client(member).post(f"/api/v1.0/documents/{page.id}/public-join/")
    request = models.DocumentAskForAccess.objects.get(user=member)

    response = _client(page_admin).post(
        f"/api/v1.0/documents/{page.id}/ask-for-access/{request.id}/accept/",
        {"role": "reader"},
        format="json",
    )

    assert response.status_code == 204
    assert page.accesses.get(user=member).role == "reader"
    assert not space.accesses.filter(user=member).exists()
    space_request = models.DocumentAskForAccess.objects.get(user=member)
    assert space_request.document == space
    assert not workspace.accesses.filter(user=member).exists()
    assert (
        models.WorkspaceJoinRequest.objects.get(workspace=workspace, user=member).via
        == "page"
    )


@pytest.mark.usefixtures("approval")
def test_declined_by_the_page_the_platform_managers_decide():
    """The newcomer isn't left waiting for nobody."""
    platform_manager = factories.UserFactory(platform_role="manager")
    owner = factories.UserFactory()
    page = factories.DocumentFactory(
        link_reach="public", users=[(owner, "owner")], title="Plan"
    )
    newcomer = factories.UserFactory()
    registrations.check_sign_in(newcomer, True, page_signups.asker(_join_cookie(page)))
    request = models.DocumentAskForAccess.objects.get(user=newcomer)

    response = _client(owner).delete(
        f"/api/v1.0/documents/{page.id}/ask-for-access/{request.id}/"
    )

    assert response.status_code == 204
    newcomer.refresh_from_db()
    assert newcomer.registration_status == registrations.PENDING
    assert models.Notification.objects.get(recipient=platform_manager).kind == (
        models.Notification.KIND_SIGNUP
    )
    assert not models.Notification.objects.filter(
        kind=models.Notification.KIND_PAGE_REQUEST
    ).exists()


def test_a_member_asks_nothing():
    """Already in, asking changes nothing."""
    owner = factories.UserFactory()
    page = factories.DocumentFactory(link_reach="public", users=[(owner, "owner")])

    response = _client(owner).post(f"/api/v1.0/documents/{page.id}/public-join/")

    assert response.status_code == 201
    assert response.json()["status"] == "member"
    assert not models.DocumentAskForAccess.objects.exists()
    assert not mail.outbox
