CREATE TABLE card (
    card_id   varchar(32) PRIMARY KEY,
    home_lat  double precision NOT NULL,
    home_long double precision NOT NULL
);

CREATE TABLE payment (
    payment_id    varchar(64) PRIMARY KEY,
    card_id       varchar(32) NOT NULL REFERENCES card,
    paid_at       timestamptz NOT NULL,
    amount_cents  bigint NOT NULL CHECK (amount_cents > 0),
    category      varchar(32) NOT NULL,
    merchant      varchar(120) NOT NULL,
    merchant_lat  double precision NOT NULL,
    merchant_long double precision NOT NULL,
    received_at   timestamptz NOT NULL
);

-- Messages that still have to go to Kafka. A row is deleted when Kafka has confirmed it.
CREATE TABLE outbox (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    topic       varchar(100) NOT NULL,
    message_key varchar(100) NOT NULL,
    body        text NOT NULL,
    saved_at    timestamptz NOT NULL DEFAULT now()
);
