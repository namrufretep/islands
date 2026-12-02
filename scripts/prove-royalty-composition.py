"""Compositional royalty proof: exact integer model + separately checked local EVM lemma.

The direct full-width Halmos checks remain unchanged. The final bridge uses the
standard unsigned EVM DIV semantics and the previously checked library definition.
This is not a single end-to-end symbolic EVM execution proof or security audit.
"""
from z3 import Ints, Or, Solver, unsat

MAX = (1 << 256) - 1

def prove(name, constraints, violation):
    s = Solver()
    s.set(timeout=10000)
    s.add(*constraints, violation)
    result = s.check()
    if result != unsat:
        raise SystemExit(f"{name}: {result}; proof not established")
    print(f"PASS {name}: UNSAT", flush=True)

# Every uint256 has exactly 64 base-16 digits including leading zeroes.
x, q, r, d, p, k, t = Ints("x q r d p k t")
prove("Euclidean witness existence and bounds for every uint256",
      [x >= 0, x <= MAX, q == x / 10, r == x % 10],
      Or(q < 0, q > MAX // 10, r < 0, r >= 10, x != 10*q+r))

# Base case for long division: prefix, quotient and remainder all zero.
prove("zero-prefix base case", [p == 0, q == 0, r == 0],
      Or(p != 10*q+r, r < 0, r >= 10, q < 0))

# An arbitrary hex digit d extends the prefix. The small local transition
# has the same bounds as the independently checked Solidity digit lemma.
local = [r >= 0, r < 10, d >= 0, d < 16,
         k == (16*r+d)/10, t == (16*r+d)%10]
prove("local digit transition", local,
      Or(k < 0, k >= 16, t < 0, t >= 10, 16*r+d != 10*k+t))

# Induction step: assume the invariant for a prefix, not for the unknown
# final sale. No assumption on the final quotient or remainder is needed.
newp, newq = 16*p+d, 16*q+k
prefix = [p >= 0, p <= MAX//16, q >= 0, p == 10*q+r,
          r >= 0, r < 10, d >= 0, d < 16, k >= 0, k < 16,
          t >= 0, t < 10, 16*r+d == 10*k+t]
prove("prefix induction and checked uint256 arithmetic", prefix,
      Or(newp < 0, newp > MAX, newq < 0, newq > MAX//10,
         16*p > MAX, 16*q > MAX, newp != 10*newq+t,
         10*newq > newp, 10*newq > MAX, newp-10*newq != t,
         newp-10*newq < 0, newp-10*newq >= 10))

# Coverage for every extension: no uint256 value or leading zero is excluded.
for n in range(1,65):
    upper = 16**n-1
    prev_upper = 16**(n-1)-1
    prove(f"digit coverage {n}/64", [x >= 0, x <= upper,
          p == x/16, d == x%16],
          Or(p < 0, p > prev_upper, p > MAX//16,
             d < 0, d >= 16, x != 16*p+d))

# Unique quotient: any valid witness must equal the actual unsigned floor
# division. EVM DIV for a nonzero constant 10 has these integer semantics.
prove("unique quotient equals floor division", [x >= 0, x <= MAX,
      q >= 0, r >= 0, r < 10, x == 10*q+r],
      q != x/10)

prove("final floor and remainder, no checked arithmetic overflow",
      [x >= 0, x <= MAX, q >= 0, r >= 0, r < 10, x == 10*q+r],
      Or(10*q > MAX, 10*q > x, x-10*q != r,
         x-10*q < 0, x-10*q >= 10, q > x, (x-q)+q != x))

print("Compositional integer proof passed for all uint256 values.")
print("Requires local EVM digit lemma and actual library-definition check; direct full-width Halmos floor/remainder gates remain unchanged.")
