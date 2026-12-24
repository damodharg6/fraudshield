-- One row per payment. The primary key is what makes "one payment, one decision" true, even if Kafka delivers the
-- same message many times or two copies of the service read it together.
CREATE TABLE decision (
    payment_id    varchar(64) PRIMARY KEY,
    card_id       varchar(32) NOT NULL,
    paid_at       timestamptz NOT NULL,
    amount_cents  bigint NOT NULL CHECK (amount_cents > 0),
    category      varchar(32) NOT NULL,
    merchant      varchar(120) NOT NULL,
    merchant_lat  double precision NOT NULL,
    merchant_long double precision NOT NULL,
    outcome       varchar(10) NOT NULL CHECK (outcome IN ('APPROVE', 'REVIEW', 'BLOCK')),
    chance        double precision CHECK (chance BETWEEN 0 AND 1), -- empty when the rules decided
    version       varchar(40) NOT NULL,
    reasons       jsonb NOT NULL,
    features      jsonb NOT NULL,
    received_at   timestamptz NOT NULL,
    decided_at    timestamptz NOT NULL
);

CREATE INDEX decision_by_card ON decision (card_id, paid_at DESC, payment_id DESC);
