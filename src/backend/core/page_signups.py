"""
Collaborators: joining a page from its public link.

Someone reading a public page signed out sees a button to sign up or sign in
and join it. Their request is an access request on the page
(`DocumentAskForAccess` with `from_public_link`), answered in the page's
share dialog like any other, and it reaches the page's managers (its owners
and administrators, also through the space above it or a group) by email and
in their inbox, saying who waits to join which page.

A newcomer coming that way waits for the page's managers, not for the
platform managers (see core.registrations): approving the request lets them
in, as an invitation by email does. If the page's managers decline it, their
registration goes to the platform managers as usual.

Once approved, they get the role on the page and join what it belongs to: a
reader of its space and a member of its workspace. Where the one approving
doesn't administer the space or the workspace, the person asks to join it
instead, so a page manager never brings anyone into a whole space or
workspace on their own.
"""

import logging
import uuid

from django.db import transaction
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from core import joining, models, registrations
from core.choices import (
    PRIVILEGED_ROLES,
    WORKSPACE_PRIVILEGED_ROLES,
    JoinViaChoices,
    LinkReachChoices,
    RoleChoices,
)

logger = logging.getLogger(__name__)

# Set by the frontend before leaving to sign in from the join screen: the
# page a newcomer wants to join, read when their account is made
COOKIE = "collaborators_join_page"

MEMBER = "member"
PENDING = "pending"


def public_page(document_id):
    """The page, if it exists, isn't in the trash and anyone may read it."""
    try:
        document_id = uuid.UUID(str(document_id))
    except TypeError, ValueError:
        return None
    document = models.Document.objects.filter(
        id=document_id, ancestors_deleted_at__isnull=True
    ).first()
    if document is None or document.computed_link_reach != LinkReachChoices.PUBLIC:
        return None
    return document


def page_from_request(request):
    """The public page named by the join cookie of a sign-in, if any."""
    if request is None:
        return None
    value = getattr(request, "COOKIES", {}).get(COOKIE)
    return public_page(value) if value else None


def asker(request):
    """
    For a sign-in from the join screen of a public page: a function asking
    that page's managers to let a newcomer join it (see
    `registrations.check_sign_in`), else None.
    """
    document = page_from_request(request)
    if document is None:
        return None
    return lambda user: ask(document, user) is not None


def page_managers(document):
    """
    Everyone who manages the page: an owner or administrator of it, or of a
    page above it, themselves or through a group or a workspace.
    """
    accesses = models.DocumentAccess.objects.filter(
        document__path__in=document.get_self_and_ancestors_paths(),
        role__in=PRIVILEGED_ROLES,
    )
    user_ids = set(accesses.values_list("user_id", flat=True)) - {None}
    teams = [team for team in accesses.values_list("team", flat=True) if team]
    query = Q(id__in=user_ids)
    if teams:
        query |= Q(collaborator_teams__overlap=teams)
    return models.User.objects.filter(
        query, is_active=True, registration_status=registrations.APPROVED
    ).distinct()


def status(document, user):
    """ "member", "pending" or None: where the user stands with the page."""
    if not user.is_authenticated:
        return None
    if (
        user.registration_status == registrations.APPROVED
        and document.get_role(user) is not None
    ):
        return MEMBER
    if models.DocumentAskForAccess.objects.filter(
        document=document, user=user
    ).exists():
        return PENDING
    return None


def ask(document, user):
    """
    Ask the page's managers to let the user join it (once), by email and in
    their inbox. Return the request, or None when they are a member already.
    """
    if status(document, user) == MEMBER:
        return None
    with transaction.atomic():
        request, created = models.DocumentAskForAccess.objects.get_or_create(
            document=document,
            user=user,
            defaults={"role": RoleChoices.READER, "from_public_link": True},
        )
        if not created:
            if not request.from_public_link:
                request.from_public_link = True
                request.save(update_fields=["from_public_link", "updated_at"])
            return request
        managers = list(page_managers(document))
        for manager in managers:
            models.Notification.objects.create(
                recipient=manager,
                actor=user,
                kind=models.Notification.KIND_PAGE_REQUEST,
                document=document,
            )
    newcomer = user.registration_status != registrations.APPROVED
    for manager in managers:
        _email_manager(manager, user, document, newcomer)
    if newcomer:
        registrations.send_email(
            user,
            _("Your registration was received"),
            _(
                "Thank you for registering. The managers of the page “{page}” "
                "will review your request to join it; you will receive an "
                "email once it is accepted."
            ).format(page=_title(document)),
        )
    return request


def _title(document):
    return document.title or str(_("Untitled page"))


def _email_manager(manager, user, document, newcomer):
    """Tell one of the page's managers who waits to join it."""
    name = user.full_name or user.email
    if newcomer:
        message = _(
            "{name} ({email}) signed up to Collaborators from the public link "
            "of the page “{page}” and waits for your approval to join it. "
            "Approving lets them in to Collaborators as a member of this page "
            "(and of its space and workspace, if it belongs to one). Open the "
            "page, then Share, to approve or decline."
        )
    else:
        message = _(
            "{name} ({email}) came from the public link of the page “{page}” "
            "and waits for your approval to become a member of it (and of its "
            "space and workspace, if it belongs to one). Open the page, then "
            "Share, to approve or decline."
        )
    registrations.send_email(
        manager,
        # the subject is capitalised (its other letters lowercased): no names
        _("New request to join a page"),
        message.format(name=name, email=user.email, page=_title(document)),
        f"/page/{document.id}/?share=requests",
        _("See the request"),
    )


def clear_notifications(document, user):
    """Once answered, the request leaves every manager's inbox."""
    models.Notification.objects.filter(
        kind=models.Notification.KIND_PAGE_REQUEST, document=document, actor=user
    ).delete()


def approve(access_request, role, admin):
    """
    Give the role on the page, let a newcomer in, and make them a member of
    the page's space and workspace (or ask their administrators).
    """
    document = access_request.document
    user = access_request.user
    newcomer = user.registration_status != registrations.APPROVED
    with transaction.atomic():
        access_request.accept(role=role)
        clear_notifications(document, user)
        if newcomer:
            # The page's manager vouches for them, as an inviter does
            user.mark_invited()
    if newcomer:
        registrations.approve(user, admin, document=document)
    else:
        registrations.send_email(
            user,
            _("Your request to join a page is accepted"),
            _(
                "{name} accepted your request: you are now a member of the "
                "page “{page}”."
            ).format(name=admin.full_name or admin.email, page=_title(document)),
            f"/page/{document.id}/",
            _("Open the page"),
        )
    join_parents(document, user, admin)


def join_parents(document, user, admin):
    """The page's space (as a reader) and its workspace (as a member)."""
    root = document if document.is_root() else document.get_root()
    if root.id != document.id and root.is_space and root.get_role(user) is None:
        if root.get_role(admin) in PRIVILEGED_ROLES:
            models.DocumentAccess.objects.get_or_create(
                document=root, user=user, defaults={"role": RoleChoices.READER}
            )
        elif root.ancestors_deleted_at is None:
            ask(root, user)
    link = (
        models.SpaceWorkspaceLink.objects.filter(space=root, is_home=True)
        .select_related("workspace")
        .first()
    )
    if link is None:
        return
    workspace = link.workspace
    if workspace.get_role(admin) in WORKSPACE_PRIVILEGED_ROLES:
        if joining.join(workspace, user):
            models.Notification.objects.create(
                recipient=user,
                actor=admin,
                kind=models.Notification.KIND_JOIN_APPROVED,
                workspace=workspace,
            )
    else:
        joining.admit(workspace, user, via=JoinViaChoices.PAGE, always_ask=True)


def declined(access_request):
    """
    The page's managers said no: a newcomer's registration goes to the
    platform managers as usual, so they aren't left waiting.
    """
    user = access_request.user
    clear_notifications(access_request.document, user)
    if user.registration_status != registrations.PENDING:
        return
    if models.DocumentAskForAccess.objects.filter(
        user=user, from_public_link=True
    ).exists():
        return
    registrations.notify_managers(user)
