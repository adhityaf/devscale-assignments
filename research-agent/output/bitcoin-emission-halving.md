# Bitcoin block subsidy: April 2024 halving

Bitcoin’s block subsidy fell from **6.25 BTC per block before the halving to 3.125 BTC per block after it**, a reduction of **3.125 BTC per block**, or **50%**. The reported before-and-after amounts are consistent with Bitcoin Core’s subsidy rules and the account of the 2024 halving. [Bitcoin Core; *History of bitcoin*]

## Calculation

```text
Before: 6.25 BTC/block
After: 3.125 BTC/block
BTC decrease: 3.125 BTC/block
Percent decrease: 50%
```

## Findings and limitations

The percentage decrease is calculated relative to the pre-halving subsidy: `(6.25 − 3.125) ÷ 6.25 × 100`. This compares the **subsidy only**; miners may also receive transaction fees, so total block reward can differ.

## Sources

- <https://github.com/bitcoin/bitcoin/blob/master/src/validation.cpp>
- <https://github.com/bitcoin/bitcoin/blob/master/src/kernel/chainparams.cpp>
- <https://en.wikipedia.org/wiki/History_of_bitcoin>
- <https://raw.githubusercontent.com/bitcoin/bitcoin/master/src/validation.cpp>
