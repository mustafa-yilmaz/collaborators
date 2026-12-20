"""
Collaborators: joining a page from its public link (core.page_signups).

GET  /api/v1.0/documents/<id>/public-join/  — the page, and where one stands
POST /api/v1.0/documents/<id>/public-join/  — ask its managers to join it

Both answer 404 unless the page is public. A newcomer waiting for approval
of their registration may call them (see
`core.authentication.backends.SessionAuthentication`).
"""

import rest_framework as drf
from rest_framework.views import APIView

from core import choices, models, page_signups
from core.api import permissions


class PublicJoinView(APIView):
    """What the screen to join a public page shows, and asking to join it."""

    permission_classes = [permissions.IsAuthenticatedOrSafe]
    throttle_scope = "document_ask_for_access"

    @staticmethod
    def _page(pk):
        document = page_signups.public_page(pk)
        if document is None:
            raise drf.exceptions.NotFound()
        return document

    @staticmethod
    def _answer(document, user, **extra):
        return drf.response.Response(
            {
                "id": str(document.id),
                "title": document.title or "",
                "kind": "space"
                if document.kind == choices.DocumentKindChoices.SPACE
                else "page",
                "has_logo": models.ItemLogo.objects.filter(document=document).exists(),
                "status": page_signups.status(document, user),
            },
            **extra,
        )

    def get(self, request, pk):
        """The page's name, whether it has a logo, and the user's status."""
        return self._answer(self._page(pk), request.user)

    def post(self, request, pk):
        """Ask the page's managers to let the signed-in user join it."""
        document = self._page(pk)
        page_signups.ask(document, request.user)
        return self._answer(document, request.user, status=drf.status.HTTP_201_CREATED)
