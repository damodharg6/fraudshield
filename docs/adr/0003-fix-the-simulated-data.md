# 3. Fix the simulated data before training on it

**Status:** accepted, December 2026

**Problem.** Real card payments are private, so we use the Sparkov generator. While checking its output, we found
three problems:

1. Every run gives different payments, so nobody could repeat our results.
2. It takes the date and the category of a payment from the same random number. Honest payments in October to
   December came from only three categories, and those hardly existed before. A model would learn the calendar, not
   fraud.
3. It removes the owner's payments on the days of a fraud. "The owner stopped paying" would then give the fraud away.

**Decision.** We keep Sparkov's customers, shops and spending habits, and replace the one function that draws the
payments. Date, category, time and amount are now drawn separately, from fixed seeds. The owner keeps paying.

Sparkov makes US dollars. We turn each dollar into ₹90 and store whole paise. The rate is fixed and is not today's
exchange rate, so the same command always makes the same data.

**How we know it works.** Two runs give files with the same SHA-256, and each category has the same share in every
quarter.

Changing the currency changed no decision: the transformer divides the amount by 90 first and sees the same numbers as
before.

**What we give up.** The spending habits are still American. Our scores cannot be compared with other projects that use
the original data.
