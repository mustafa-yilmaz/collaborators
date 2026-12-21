from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0074_collaborators_page_signups"),
    ]

    operations = [
        migrations.AddField(
            model_name="document",
            name="short_address",
            field=models.SlugField(blank=True, max_length=60, null=True, unique=True),
        ),
    ]
