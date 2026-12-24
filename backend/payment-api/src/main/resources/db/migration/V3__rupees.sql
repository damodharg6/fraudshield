-- Amounts were US cents before and are Indian paise now. Both in one table would be wrong without anybody noticing.
DO $$
BEGIN
    IF EXISTS (SELECT FROM payment) THEN
        RAISE EXCEPTION 'This database holds simulated payments in dollars. Delete them with: make reset';
    END IF;
END $$;

ALTER TABLE payment RENAME COLUMN amount_cents TO amount_paise;
ALTER TABLE payment RENAME CONSTRAINT payment_amount_cents_check TO payment_amount_paise_check;
