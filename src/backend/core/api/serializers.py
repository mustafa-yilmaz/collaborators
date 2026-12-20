"""Client serializers for the impress core app."""
# pylint: disable=too-many-lines

import mimetypes
from os.path import splitext

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils.functional import lazy
from django.utils.text import slugify
from django.utils.translation import gettext_lazy as _

import emoji
import magic
from rest_framework import serializers

from core import choices, enums, models, validators
from core.services import mime_types
from core.services.ai_services.legacy import AI_ACTIONS
from core.services.converter_services import (
    ConversionError,
    Converter,
)
from core.services.yhub_services import YHubError, YHubService
from core.utils.analytics import PosthogEventName, posthog_capture
from core.utils.anchors import is_valid_anchor
from core.utils.treebeard import create_tree_node_with_retry


class UserSerializer(serializers.ModelSerializer):
    """Serialize users."""

    full_name = serializers.SerializerMethodField(read_only=True)
    short_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = models.User
        fields = [
            "id",
            "email",
            "full_name",
            "short_name",
            "language",
            "is_first_connection",
        ]
        read_only_fields = [
            "id",
            "email",
            "full_name",
            "short_name",
            "is_first_connection",
        ]

    def get_full_name(self, instance):
        """Return the full name of the user."""
        if not instance.full_name:
            email = instance.email.split("@")[0]
            return slugify(email)

        return instance.full_name

    def get_short_name(self, instance):
        """Return the short name of the user."""
        if not instance.short_name:
            email = instance.email.split("@")[0]
            return slugify(email)

        return instance.short_name


class UserMeSerializer(UserSerializer):
    """
    The signed-in user, with where their registration stands and their
    level on the platform (core.platform_roles).
    """

    platform_role = serializers.CharField(source="platform_level", read_only=True)
    pending_page = serializers.SerializerMethodField(read_only=True)

    class Meta(UserSerializer.Meta):
        fields = [
            *UserSerializer.Meta.fields,
            "registration_status",
            "platform_role",
            "pending_page",
        ]
        read_only_fields = [
            *UserSerializer.Meta.read_only_fields,
            "registration_status",
            "platform_role",
            "pending_page",
        ]

    def get_pending_page(self, instance):
        """
        Collaborators: for a newcomer waiting, the page whose managers decide
        on them (core.page_signups), else None.
        """
        if instance.registration_status != "pending":
            return None
        request = (
            models.DocumentAskForAccess.objects.filter(
                user=instance, from_public_link=True
            )
            .select_related("document")
            .order_by("created_at")
            .first()
        )
        if request is None:
            return None
        return {
            "id": str(request.document_id),
            "title": request.document.title or "",
        }


class UserLightSerializer(UserSerializer):
    """Serialize users with limited fields."""

    class Meta:
        model = models.User
        fields = ["id", "full_name", "short_name"]
        read_only_fields = ["id", "full_name", "short_name"]


class ListDocumentSerializer(serializers.ModelSerializer):
    """Serialize documents with limited fields for display in lists."""

    is_favorite = serializers.BooleanField(read_only=True)
    nb_accesses_ancestors = serializers.IntegerField(read_only=True)
    nb_accesses_direct = serializers.IntegerField(read_only=True)
    user_role = serializers.SerializerMethodField(read_only=True)
    abilities = serializers.SerializerMethodField(read_only=True)
    deleted_at = serializers.SerializerMethodField(read_only=True)
    home_workspace = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = models.Document
        fields = [
            "id",
            "abilities",
            "ancestors_link_reach",
            "ancestors_link_role",
            "computed_link_reach",
            "computed_link_role",
            "created_at",
            "creator",
            "deleted_at",
            "depth",
            "excerpt",
            "is_favorite",
            "kind",
            "home_workspace",
            "link_role",
            "link_reach",
            "nb_accesses_ancestors",
            "nb_accesses_direct",
            "numchild",
            "path",
            "title",
            "updated_at",
            "user_role",
        ]
        read_only_fields = [
            "id",
            "abilities",
            "ancestors_link_reach",
            "ancestors_link_role",
            "computed_link_reach",
            "computed_link_role",
            "created_at",
            "creator",
            "deleted_at",
            "depth",
            "excerpt",
            "is_favorite",
            "kind",
            "home_workspace",
            "link_role",
            "link_reach",
            "nb_accesses_ancestors",
            "nb_accesses_direct",
            "numchild",
            "path",
            "updated_at",
            "user_role",
        ]

    def to_representation(self, instance):
        """Precompute once per instance"""
        paths_links_mapping = self.context.get("paths_links_mapping")

        if paths_links_mapping is not None:
            links = paths_links_mapping.get(instance.path[: -instance.steplen], [])
            instance.ancestors_link_definition = choices.get_equivalent_link_definition(
                links
            )

        return super().to_representation(instance)

    def get_abilities(self, instance) -> dict:
        """Return abilities of the logged-in user on the instance."""
        request = self.context.get("request")
        if not request:
            return {}

        return instance.get_abilities(request.user)

    def get_user_role(self, instance):
        """
        Return roles of the logged-in user for the current document,
        taking into account ancestors.
        """
        request = self.context.get("request")
        return instance.get_role(request.user) if request else None

    def get_home_workspace(self, instance):
        """For a space, the workspace that owns it, if any."""
        if not instance.is_space:
            return None
        return self.home_workspace_of(instance)

    def home_workspace_of(self, instance):
        """
        The workspace a top-level document was placed in, if any.
        Collaborators: only for those who may know it (a hidden workspace
        stays unnamed to the readers of its public spaces).
        """
        link = (
            instance.workspace_links.filter(is_home=True)
            .select_related("workspace")
            .first()
        )
        request = self.context.get("request")
        if link is None or not (request and link.workspace.is_shown_to(request.user)):
            return None
        return {
            "id": str(link.workspace.id),
            "name": link.workspace.name,
            "slug": link.workspace.slug,
        }

    def get_deleted_at(self, instance):
        """Return the deleted_at of the current document."""
        return instance.ancestors_deleted_at


class DocumentLightSerializer(serializers.ModelSerializer):
    """Minial document serializer for nesting in document accesses."""

    class Meta:
        model = models.Document
        fields = ["id", "path", "depth"]
        read_only_fields = ["id", "path", "depth"]


class DocumentSerializer(ListDocumentSerializer):
    """Serialize documents with all fields for display in detail views."""

    def get_home_workspace(self, instance):
        """
        For a space, or a page placed directly in a workspace (its menu
        offers to take it out), the workspace that owns it. Only here, one
        document at a time: lists don't look it up for every page.
        """
        if not instance.is_space and instance.depth != 1:
            return None
        return self.home_workspace_of(instance)

    file = serializers.FileField(
        required=False, write_only=True, allow_null=True, max_length=255
    )

    class Meta:
        model = models.Document
        fields = [
            "id",
            "abilities",
            "ancestors_link_reach",
            "ancestors_link_role",
            "computed_link_reach",
            "computed_link_role",
            "created_at",
            "creator",
            "deleted_at",
            "depth",
            "excerpt",
            "file",
            "is_favorite",
            "kind",
            "home_workspace",
            "link_role",
            "link_reach",
            "nb_accesses_ancestors",
            "nb_accesses_direct",
            "numchild",
            "path",
            "title",
            "updated_at",
            "user_role",
        ]
        read_only_fields = [
            "id",
            "abilities",
            "ancestors_link_reach",
            "ancestors_link_role",
            "computed_link_reach",
            "computed_link_role",
            "created_at",
            "creator",
            "deleted_at",
            "depth",
            "is_favorite",
            "kind",
            "home_workspace",
            "link_role",
            "link_reach",
            "nb_accesses_ancestors",
            "nb_accesses_direct",
            "numchild",
            "path",
            "updated_at",
            "user_role",
        ]

    def get_fields(self):
        """Dynamically make `id` read-only on PUT requests but writable on POST requests."""
        fields = super().get_fields()

        request = self.context.get("request")
        if request:
            if request.method == "POST":
                fields["id"].read_only = False

        return fields

    def validate_id(self, value):
        """Ensure the provided ID is a valid UUID and not already taken."""
        request = self.context.get("request")

        # Only check this on POST (creation)
        if request and request.method == "POST":
            if value.version not in (1, 3, 4, 5):
                raise serializers.ValidationError(
                    "The provided ID is not a valid UUID."
                )

            if models.Document.objects.filter(id=value).exists():
                raise serializers.ValidationError(
                    "A document with this ID already exists. You cannot override it."
                )

        return value

    def validate_file(self, file):
        """Add file size and type constraints as defined in settings."""
        if not file:
            return None

        # Validate file size
        if file.size > settings.CONVERSION_FILE_MAX_SIZE:
            max_size = settings.CONVERSION_FILE_MAX_SIZE // (1024 * 1024)
            raise serializers.ValidationError(
                f"File size exceeds the maximum limit of {max_size:d} MB."
            )

        _name, extension = splitext(file.name)

        if extension.lower() not in settings.CONVERSION_FILE_EXTENSIONS_ALLOWED:
            raise serializers.ValidationError(
                (
                    f"File extension {extension} is not allowed. Allowed extensions"
                    f" are: {settings.CONVERSION_FILE_EXTENSIONS_ALLOWED}."
                )
            )

        return file

    def update(self, instance, validated_data):
        """
        When no data is sent on the update, skip making the update in the database and return
        directly the instance unchanged.

        We don't rely on the update methof from the ModelSerializer to only save
        validated_data fields to not override updated value from other
        serializer like the LinkDocumentSerializer. A race condition triggering both
        serializer in the same time can lead to an overlap and data can be lost.
        """
        if not validated_data:
            return instance  # No data provided, skip the update
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        try:
            # `updated_at` is explicit because it is an `auto_now` field: it has
            # no validated_data entry and would not be written otherwise.
            instance.save(update_fields=[*validated_data, "updated_at"])
        except Exception:
            # The in-memory instance may hold values the database has not
            # accepted: reload them so the response reports the row as it is.
            instance.refresh_from_db(fields=validated_data.keys())
            raise
        return instance


class SearchDocumentSerializer(ListDocumentSerializer):
    """Serialize items for search."""

    parent = ListDocumentSerializer(many=False, read_only=True)

    class Meta:
        model = models.Document
        fields = ListDocumentSerializer.Meta.fields + ["parent"]
        read_only_fields = ListDocumentSerializer.Meta.read_only_fields + ["parent"]


class DocumentAccessSerializer(serializers.ModelSerializer):
    """Serialize document accesses."""

    document = DocumentLightSerializer(read_only=True)
    user_id = serializers.PrimaryKeyRelatedField(
        queryset=models.User.objects.all(),
        write_only=True,
        source="user",
        required=False,
        allow_null=True,
    )
    user = UserSerializer(read_only=True)
    team = serializers.CharField(required=False, allow_blank=True)
    team_label = serializers.SerializerMethodField(read_only=True)
    abilities = serializers.SerializerMethodField(read_only=True)
    max_ancestors_role = serializers.SerializerMethodField(read_only=True)
    max_role = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = models.DocumentAccess
        resource_field_name = "document"
        fields = [
            "id",
            "document",
            "user",
            "user_id",
            "team",
            "team_label",
            "role",
            "abilities",
            "max_ancestors_role",
            "max_role",
            "updated_at",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "document",
            "abilities",
            "max_ancestors_role",
            "max_role",
            "updated_at",
            "created_at",
        ]

    def get_abilities(self, instance) -> dict:
        """Return abilities of the logged-in user on the instance."""
        request = self.context.get("request")
        if request:
            return instance.get_abilities(request.user)
        return {}

    def get_team_label(self, instance):
        """Human readable name of the group or workspace the access is granted to."""
        return models.get_team_label(instance.team) if instance.team else None

    def get_max_ancestors_role(self, instance):
        """Return max_ancestors_role if annotated; else None."""
        return getattr(instance, "max_ancestors_role", None)

    def get_max_role(self, instance):
        """Return max_ancestors_role if annotated; else None."""
        return choices.RoleChoices.max(
            getattr(instance, "max_ancestors_role", None),
            instance.role,
        )

    def update(self, instance, validated_data):
        """Make "user" field readonly but only on update."""
        validated_data.pop("team", None)
        validated_data.pop("user", None)
        return super().update(instance, validated_data)


class DocumentAccessLightSerializer(DocumentAccessSerializer):
    """Serialize document accesses with limited fields."""

    user = UserLightSerializer(read_only=True)

    class Meta:
        model = models.DocumentAccess
        resource_field_name = "document"
        fields = [
            "id",
            "document",
            "user",
            "team",
            "team_label",
            "role",
            "abilities",
            "max_ancestors_role",
            "max_role",
            "updated_at",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "document",
            "team",
            "team_label",
            "role",
            "abilities",
            "max_ancestors_role",
            "max_role",
            "updated_at",
            "created_at",
        ]


class ServerCreateDocumentSerializer(serializers.Serializer):
    """
    Serializer for creating a document from a server-to-server request.

    Expects 'content' as a markdown string, which is converted to our internal format
    via a Node.js microservice. The conversion is handled automatically, so third parties
    only need to provide markdown.

    Both "sub" and "email" are required because the external app calling doesn't know
    if the user will pre-exist in Docs database. If the user pre-exist, we will ignore the
    submitted "email" field and use the email address set on the user account in our database
    """

    # Document
    title = serializers.CharField(required=True)
    content = serializers.CharField(required=True)
    # User
    sub = serializers.CharField(
        required=True, validators=[validators.sub_validator], max_length=255
    )
    email = serializers.EmailField(required=True)
    language = serializers.ChoiceField(
        required=False, choices=lazy(lambda: settings.LANGUAGES, tuple)()
    )
    send_notification_email = serializers.BooleanField(required=False, default=True)
    # Invitation
    message = serializers.CharField(required=False)
    subject = serializers.CharField(required=False)

    def create(self, validated_data):
        """Create the document and associate it with the user or send an invitation."""
        language = validated_data.get("language", settings.LANGUAGE_CODE)

        # Get the user on its sub (unique identifier). Default on email if allowed in settings
        email = validated_data["email"]

        try:
            user = models.User.objects.get_user_by_sub_or_email(
                validated_data["sub"], email
            )
        except models.DuplicateEmailError as err:
            raise serializers.ValidationError({"email": [err.message]}) from err

        if user:
            email = user.email
            language = user.language or language

        try:
            document_content = Converter().convert(
                validated_data["content"], mime_types.MARKDOWN, mime_types.YJS
            )
        except ConversionError as err:
            raise serializers.ValidationError(
                {"content": ["Could not convert content"]}
            ) from err

        with transaction.atomic():
            document = create_tree_node_with_retry(
                lambda: models.Document.add_root(
                    title=validated_data["title"],
                    creator=user,
                )
            )

            if user:
                # Associate the document with the pre-existing user
                models.DocumentAccess.objects.create(
                    document=document,
                    role=models.RoleChoices.OWNER,
                    user=user,
                )
            else:
                # The user doesn't exist in our database: we need to invite him/her
                models.Invitation.objects.create(
                    document=document,
                    email=email,
                    role=models.RoleChoices.OWNER,
                )

            # the accesses exist by now, so the owner has access to the very
            # first version of the document the collaboration server saves
            try:
                YHubService(user=user).create_ydoc(document, document_content)
            except YHubError as err:
                raise serializers.ValidationError(
                    {"content": ["Could not save the document content"]}
                ) from err

        posthog_capture(PosthogEventName.DOC_CREATED, user, {}, document=document)
        posthog_capture(
            PosthogEventName.DOC_IMPORTED,
            user,
            {
                "content_type": mime_types.MARKDOWN,
                "create_for_owner": True,
            },
            document=document,
        )

        if validated_data.get("send_notification_email", True):
            self._send_email_notification(document, validated_data, email, language)
        return document

    def _send_email_notification(self, document, validated_data, email, language):
        """Notify the user about the newly created document."""
        subject = validated_data.get("subject") or _(
            "A new document was created on your behalf!"
        )
        context = {
            "message": validated_data.get("message")
            or _("You have been granted ownership of a new page:"),
            "title": subject,
        }
        document.send_email(subject, [email], context, language)

    def update(self, instance, validated_data):
        """
        This serializer does not support updates.
        """
        raise NotImplementedError("Update is not supported for this serializer.")


class LinkDocumentSerializer(serializers.ModelSerializer):
    """
    Serialize link configuration for documents.
    We expose it separately from document in order to simplify and secure access control.
    """

    link_reach = serializers.ChoiceField(
        choices=models.LinkReachChoices.choices, required=True
    )

    class Meta:
        model = models.Document
        fields = [
            "link_role",
            "link_reach",
        ]

    def validate(self, attrs):
        """Validate that link_role and link_reach are compatible using get_select_options."""
        link_reach = attrs.get("link_reach")
        link_role = attrs.get("link_role")

        if not link_reach:
            raise serializers.ValidationError(
                {"link_reach": _("This field is required.")}
            )

        # Get available options based on ancestors' link definition
        available_options = models.LinkReachChoices.get_select_options(
            **self.instance.ancestors_link_definition
        )

        # Validate link_reach is allowed
        if link_reach not in available_options:
            msg = _(
                "Link reach '%(link_reach)s' is not allowed based on parent document configuration."
            )
            raise serializers.ValidationError(
                {"link_reach": msg % {"link_reach": link_reach}}
            )

        # Validate link_role is compatible with link_reach
        allowed_roles = available_options[link_reach]

        # Restricted reach: link_role must be None
        if link_reach == models.LinkReachChoices.RESTRICTED:
            if link_role is not None:
                raise serializers.ValidationError(
                    {
                        "link_role": (
                            "Cannot set link_role when link_reach is 'restricted'. "
                            "Link role must be null for restricted reach."
                        )
                    }
                )
            return attrs
        # Non-restricted: link_role must be in allowed roles
        if link_role not in allowed_roles:
            allowed_roles_str = ", ".join(allowed_roles) if allowed_roles else "none"
            raise serializers.ValidationError(
                {
                    "link_role": (
                        f"Link role '{link_role}' is not allowed for link reach '{link_reach}'. "
                        f"Allowed roles: {allowed_roles_str}"
                    )
                }
            )
        return attrs


class DocumentDuplicationSerializer(serializers.Serializer):
    """
    Serializer for duplicating a document.
    Allows specifying whether to keep access permissions,
    and whether to duplicate descendant documents as well
    (deep copy) or not (shallow copy).
    """

    with_accesses = serializers.BooleanField(default=False)
    with_descendants = serializers.BooleanField(default=False)

    def create(self, validated_data):
        """
        This serializer is not intended to create objects.
        """
        raise NotImplementedError("This serializer does not support creation.")

    def update(self, instance, validated_data):
        """
        This serializer is not intended to update objects.
        """
        raise NotImplementedError("This serializer does not support updating.")


# Suppress the warning about not implementing `create` and `update` methods
# since we don't use a model and only rely on the serializer for validation
# pylint: disable=abstract-method
class FileUploadSerializer(serializers.Serializer):
    """Receive file upload requests."""

    file = serializers.FileField()

    def validate_file(self, file):
        """Add file size and type constraints as defined in settings."""
        # Validate file size
        if file.size > settings.DOCUMENT_IMAGE_MAX_SIZE:
            max_size = settings.DOCUMENT_IMAGE_MAX_SIZE // (1024 * 1024)
            raise serializers.ValidationError(
                f"File size exceeds the maximum limit of {max_size:d} MB."
            )

        extension = file.name.rpartition(".")[-1] if "." in file.name else None

        # Read the first few bytes to determine the MIME type accurately
        mime = magic.Magic(mime=True)
        magic_mime_type = mime.from_buffer(file.read(1024))
        file.seek(0)  # Reset file pointer to the beginning after reading
        self.context["is_unsafe"] = False
        if settings.DOCUMENT_ATTACHMENT_CHECK_UNSAFE_MIME_TYPES_ENABLED:
            self.context["is_unsafe"] = (
                magic_mime_type in settings.DOCUMENT_UNSAFE_MIME_TYPES
            )

            extension_mime_type, _ = mimetypes.guess_type(file.name)

            # Try guessing a coherent extension from the mimetype
            if extension_mime_type != magic_mime_type:
                self.context["is_unsafe"] = True

        guessed_ext = mimetypes.guess_extension(magic_mime_type)
        # Missing extensions or extensions longer than 5 characters (it's as long as an extension
        # can be) are replaced by the extension we eventually guessed from mimetype.
        if (extension is None or len(extension) > 5) and guessed_ext:
            extension = guessed_ext[1:]

        if extension is None:
            raise serializers.ValidationError("Could not determine file extension.")

        self.context["expected_extension"] = extension
        self.context["content_type"] = magic_mime_type
        self.context["file_name"] = file.name

        return file

    def validate(self, attrs):
        """Override validate to add the computed extension to validated_data."""
        attrs["expected_extension"] = self.context["expected_extension"]
        attrs["is_unsafe"] = self.context["is_unsafe"]
        attrs["content_type"] = self.context["content_type"]
        attrs["file_name"] = self.context["file_name"]
        return attrs


class InvitationSerializer(serializers.ModelSerializer):
    """Serialize invitations."""

    abilities = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = models.Invitation
        fields = [
            "id",
            "abilities",
            "created_at",
            "email",
            "document",
            "role",
            "issuer",
            "is_expired",
        ]
        read_only_fields = [
            "id",
            "abilities",
            "created_at",
            "document",
            "issuer",
            "is_expired",
        ]

    def get_abilities(self, invitation) -> dict:
        """Return abilities of the logged-in user on the instance."""
        request = self.context.get("request")
        if request:
            return invitation.get_abilities(request.user)
        return {}

    def validate(self, attrs):
        """Validate invitation data."""
        request = self.context.get("request")
        user = getattr(request, "user", None)

        attrs["document_id"] = self.context["resource_id"]

        # Only set the issuer if the instance is being created
        if self.instance is None:
            attrs["issuer"] = user

        if attrs.get("email"):
            attrs["email"] = attrs["email"].lower()

        return attrs

    def validate_role(self, role):
        """Custom validation for the role field."""
        request = self.context.get("request")
        user = getattr(request, "user", None)
        document_id = self.context["resource_id"]

        # If the role is OWNER, check if the user has OWNER access
        if role == models.RoleChoices.OWNER:
            if not models.DocumentAccess.objects.filter(
                Q(user=user) | Q(team__in=user.teams),
                document=document_id,
                role=models.RoleChoices.OWNER,
            ).exists():
                raise serializers.ValidationError(
                    "Only owners of a document can invite other users as owners."
                )

        return role


class RoleSerializer(serializers.Serializer):
    """Serializer validating role choices."""

    role = serializers.ChoiceField(
        choices=models.RoleChoices.choices, required=False, allow_null=True
    )


class DocumentAskForAccessCreateSerializer(serializers.Serializer):
    """Serializer for creating a document ask for access."""

    role = serializers.ChoiceField(
        choices=[
            role for role in choices.RoleChoices if role != models.RoleChoices.OWNER
        ],
        required=False,
        default=models.RoleChoices.READER,
    )


class DocumentAskForAccessSerializer(serializers.ModelSerializer):
    """Serializer for document ask for access model"""

    abilities = serializers.SerializerMethodField(read_only=True)
    user = UserSerializer(read_only=True)

    class Meta:
        model = models.DocumentAskForAccess
        fields = [
            "id",
            "document",
            "user",
            "role",
            "created_at",
            "abilities",
        ]
        read_only_fields = ["id", "document", "user", "role", "created_at", "abilities"]

    def get_abilities(self, instance) -> dict:
        """Return abilities of the logged-in user on the instance."""
        request = self.context.get("request")
        if request:
            return instance.get_abilities(request.user)
        return {}


class AITransformSerializer(serializers.Serializer):
    """Serializer for AI transform requests."""

    action = serializers.ChoiceField(choices=AI_ACTIONS, required=True)
    text = serializers.CharField(required=True)

    def validate_text(self, value):
        """Ensure the text field is not empty."""

        if len(value.strip()) == 0:
            raise serializers.ValidationError("Text field cannot be empty.")
        return value


class AITranslateSerializer(serializers.Serializer):
    """Serializer for AI translate requests."""

    language = serializers.ChoiceField(
        choices=tuple(enums.ALL_LANGUAGES.items()), required=True
    )
    text = serializers.CharField(required=True)

    def validate_text(self, value):
        """Ensure the text field is not empty."""

        if len(value.strip()) == 0:
            raise serializers.ValidationError("Text field cannot be empty.")
        return value


class MoveDocumentSerializer(serializers.Serializer):
    """
    Serializer for validating input data to move a document within the tree structure.

    Fields:
        - target_document_id (UUIDField): The ID of the target parent document where the
            document should be moved. This field is required and must be a valid UUID.
        - position (ChoiceField): Specifies the position of the document in relation to
            the target parent's children.
          Choices:
            - "first-child": Place the document as the first child of the target parent.
            - "last-child": Place the document as the last child of the target parent (default).
            - "left": Place the document as the left sibling of the target parent.
            - "right": Place the document as the right sibling of the target parent.

    Example:
        Input payload for moving a document:
        {
            "target_document_id": "123e4567-e89b-12d3-a456-426614174000",
            "position": "first-child"
        }

    Notes:
        - The `target_document_id` is mandatory.
        - The `position` defaults to "last-child" if not provided.
    """

    target_document_id = serializers.UUIDField(required=True)
    position = serializers.ChoiceField(
        choices=enums.MoveNodePositionChoices.choices,
        default=enums.MoveNodePositionChoices.LAST_CHILD,
    )


class ReactionSerializer(serializers.ModelSerializer):
    """Serialize reactions."""

    users = UserLightSerializer(many=True, read_only=True)

    class Meta:
        model = models.Reaction
        fields = [
            "id",
            "emoji",
            "created_at",
            "users",
        ]
        read_only_fields = ["id", "created_at", "users"]

    def validate_emoji(self, value):
        """Ensure the reaction is a single emoji."""
        if not emoji.is_emoji(value):
            raise serializers.ValidationError("Reaction must be a single valid emoji.")
        return value


class CommentSerializer(serializers.ModelSerializer):
    """Serialize comments (nested under a thread) with reactions and abilities."""

    user = UserLightSerializer(read_only=True)
    abilities = serializers.SerializerMethodField()
    reactions = ReactionSerializer(many=True, read_only=True)

    class Meta:
        model = models.Comment
        fields = [
            "id",
            "user",
            "body",
            "created_at",
            "updated_at",
            "reactions",
            "abilities",
        ]
        read_only_fields = [
            "id",
            "user",
            "created_at",
            "updated_at",
            "reactions",
            "abilities",
        ]

    def validate(self, attrs):
        """Validate comment data.

        Bind the thread to the document named in the URL path: a comment must
        never be stored in a thread that belongs to another document, even when
        the caller is allowed to comment on that other document.
        """
        thread_id = self.context["thread_id"]

        if not models.Thread.objects.filter(
            pk=thread_id,
            document_id=self.context["document_id"],
        ).exists():
            raise serializers.ValidationError(
                {"thread_id": "This thread does not belong to this document."}
            )
        attrs["thread_id"] = thread_id
        return attrs

    def get_abilities(self, obj):
        """Return comment's abilities."""
        request = self.context.get("request")
        if request:
            return obj.get_abilities(request.user)
        return {}


class ThreadSerializer(serializers.ModelSerializer):
    """Serialize threads in a backward compatible shape for current frontend.

    We expose a flatten representation where ``content`` maps to the first
    comment's body. Creating a thread requires a ``content`` field which is
    stored as the first comment.
    """

    creator = UserLightSerializer(read_only=True)
    abilities = serializers.SerializerMethodField(read_only=True)
    body = serializers.JSONField(write_only=True, required=True)
    comments = serializers.SerializerMethodField(read_only=True)
    comments = CommentSerializer(many=True, read_only=True)

    class Meta:
        model = models.Thread
        fields = [
            "id",
            "body",
            "created_at",
            "updated_at",
            "creator",
            "abilities",
            "comments",
            "resolved",
            "resolved_at",
            "resolved_by",
            "metadata",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
            "creator",
            "abilities",
            "comments",
            "resolved",
            "resolved_at",
            "resolved_by",
            "metadata",
        ]

    def validate(self, attrs):
        """Validate thread data."""
        request = self.context.get("request")
        user = getattr(request, "user", None)

        attrs["document_id"] = self.context["resource_id"]
        attrs["creator_id"] = user.id if user else None

        return attrs

    def get_abilities(self, thread):
        """Return thread's abilities."""
        request = self.context.get("request")
        if request:
            return thread.get_abilities(request.user)
        return {}


class MentionSerializer(serializers.ModelSerializer):
    """Serialize mentions of users in a document body or comment thread.

    Expects the document on which the mention is created in the context.
    """

    document_id = serializers.PrimaryKeyRelatedField(source="document", read_only=True)
    # A block id, or "cell:<table>:<row>:<column>" for a Loop table cell
    anchor_id = serializers.CharField(max_length=255)
    mentioned_user_id = serializers.PrimaryKeyRelatedField(
        queryset=models.User.objects.filter(is_active=True),
        source="mentioned_user",
        required=False,
        allow_null=True,
        default=None,
    )
    # Mention a group (a team string) instead of a person
    mentioned_team = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=""
    )
    reason = serializers.ChoiceField(
        choices=["mention", "assignment"], required=False, default="mention"
    )
    mentioned_by_user_id = serializers.PrimaryKeyRelatedField(
        source="mentioned_by_user", read_only=True
    )
    thread_id = serializers.PrimaryKeyRelatedField(
        queryset=models.Thread.objects.all(),
        source="thread",
        required=False,
        allow_null=True,
        default=None,
    )

    class Meta:
        model = models.Mention
        fields = [
            "id",
            "document_id",
            "anchor_id",
            "thread_id",
            "mentioned_user_id",
            "mentioned_team",
            "reason",
            "mentioned_by_user_id",
            "created_at",
            "notified_at",
        ]
        read_only_fields = [
            "id",
            "document_id",
            "mentioned_by_user_id",
            "created_at",
            "notified_at",
        ]

    def validate_anchor_id(self, anchor_id):
        """A block id (UUID) or a Loop table cell."""
        if not is_valid_anchor(anchor_id):
            raise serializers.ValidationError("Must be a valid UUID or table cell.")
        return anchor_id

    def validate(self, attrs):
        """
        Mention exactly one person or group. A mentioned person must be able to
        see where they are mentioned: the comments need a commenting role, the
        page and its tables only need to be readable.
        """
        user = attrs.get("mentioned_user")
        team = attrs.get("mentioned_team")
        if bool(user) == bool(team):
            raise serializers.ValidationError(
                {"mentioned_user_id": "Mention either a user or a group."}
            )
        if team:
            if models.parse_team(team)[0] is None:
                raise serializers.ValidationError({"mentioned_team": "Unknown group."})
            return attrs

        document = models.Document.objects.annotate_user_roles(user).get(
            pk=self.context["document"].pk
        )
        role = document.get_role(user)
        if role is None:
            raise serializers.ValidationError(
                {"mentioned_user_id": "This user does not have access to the document."}
            )

        # A reader cannot see comments, mentioning them there would lead nowhere
        if attrs.get("thread") and role not in choices.COMMENTING_ROLES:
            raise serializers.ValidationError(
                {
                    "mentioned_user_id": (
                        "This user is not allowed to comment on the document."
                    )
                }
            )
        return attrs

    def validate_thread_id(self, thread):
        """Ensure the thread belongs to the document on which the mention is created."""
        document = self.context["document"]
        if thread is not None and thread.document_id != document.id:
            raise serializers.ValidationError(
                "The thread does not belong to this page."
            )
        return thread


class SearchQueryParamDocumentSerializer(serializers.Serializer):
    """Serializer for fulltext search requests through Find application"""

    q = serializers.CharField(required=True, allow_blank=True, trim_whitespace=True)
    document = serializers.UUIDField(required=False)
