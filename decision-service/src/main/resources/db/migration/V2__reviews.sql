-- What a person found out about a payment. One answer per payment.
CREATE TABLE review (
    payment_id  varchar(64) PRIMARY KEY REFERENCES decision,
    verdict     varchar(10) NOT NULL CHECK (verdict IN ('FRAUD', 'GENUINE')),
    reviewer    varchar(60) NOT NULL,
    note        varchar(500) NOT NULL,
    reviewed_at timestamptz NOT NULL
);

CREATE INDEX decision_newest ON decision (decided_at DESC);
CREATE INDEX decision_to_check ON decision (outcome, decided_at DESC) WHERE outcome <> 'APPROVE';

-- Decisions and reviews are the audit trail. The database itself refuses to change or delete them.
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is an audit trail and cannot be changed', TG_TABLE_NAME;
END
$$;

CREATE TRIGGER decision_is_final BEFORE UPDATE OR DELETE ON decision
    FOR EACH ROW EXECUTE FUNCTION refuse_change();
CREATE TRIGGER review_is_final BEFORE UPDATE OR DELETE ON review
    FOR EACH ROW EXECUTE FUNCTION refuse_change();
