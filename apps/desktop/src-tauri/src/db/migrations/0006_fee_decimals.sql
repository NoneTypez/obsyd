-- 0006: a fee is stored in the decimals of its own coin (N04, ADR 0055). Until now every fee was written with 18
-- decimals, the decimals of EVM coins, so a Bitcoin fee in satoshi read 10^10 times too small. Stored Bitcoin rows
-- get their 8; every other row keeps its value.
UPDATE transactions SET fee_decimals = 8 WHERE chain_key = 'bitcoin' AND fee_raw IS NOT NULL;
