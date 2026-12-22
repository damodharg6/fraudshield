-- Amounts were US cents before and are Indian paise now. Both in one table would be wrong without anybody noticing.
DO $$
BEGIN
    IF EXISTS (SELECT FROM decision) THEN
        RAISE EXCEPTION 'This database holds decisions in dollars. Delete them with: make reset';
    END IF;
END $$;

ALTER TABLE decision RENAME COLUMN amount_cents TO amount_paise;
ALTER TABLE decision RENAME CONSTRAINT decision_amount_cents_check TO decision_amount_paise_check;
