-- The USD value of each transaction and of its fee (J03): amount × price and fee × the price of the network's coin,
-- exact digits and a scale, written once by the first valuation with a price of the last day and never revalued
-- (the volume of a project is the value at the time of the deal). NULL until valued; a row without a price stays
-- NULL. A later fetch that changes the amount or the fee clears the value of that part.

ALTER TABLE transactions ADD COLUMN usd_raw TEXT
    CHECK (usd_raw IS NULL OR (usd_raw <> '' AND usd_raw NOT GLOB '*[^0-9]*'));
ALTER TABLE transactions ADD COLUMN usd_decimals INTEGER
    CHECK (usd_decimals IS NULL OR usd_decimals BETWEEN 0 AND 255);
ALTER TABLE transactions ADD COLUMN fee_usd_raw TEXT
    CHECK (fee_usd_raw IS NULL OR (fee_usd_raw <> '' AND fee_usd_raw NOT GLOB '*[^0-9]*'));
ALTER TABLE transactions ADD COLUMN fee_usd_decimals INTEGER
    CHECK (fee_usd_decimals IS NULL OR fee_usd_decimals BETWEEN 0 AND 255);

-- Only the rows still waiting for a value are read by each valuation.
CREATE INDEX transactions_unvalued ON transactions (chain_key)
    WHERE usd_raw IS NULL OR (fee_raw IS NOT NULL AND fee_usd_raw IS NULL);
