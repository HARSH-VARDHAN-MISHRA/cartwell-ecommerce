from django.db import migrations

CREATE = """
CREATE FUNCTION refuse_audit_log_change() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'The audit log cannot be changed (% refused).', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_is_immutable
BEFORE UPDATE OR DELETE ON catalog_auditlog
FOR EACH ROW EXECUTE FUNCTION refuse_audit_log_change();
"""

DROP = """
DROP TRIGGER audit_log_is_immutable ON catalog_auditlog;
DROP FUNCTION refuse_audit_log_change();
"""


class Migration(migrations.Migration):
    """The log is protected by the database itself, so not even a bug in our code can change it."""

    dependencies = [("catalog", "0002_initial")]
    operations = [migrations.RunSQL(CREATE, DROP)]
