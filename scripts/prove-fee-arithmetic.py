"""Supplemental integer-model proofs. Not an EVM bytecode proof or audit."""
from z3 import Int, Solver, Or, unsat

MAX = (1 << 256) - 1
SHARES = (60, 25, 10, 3, 2)

def prove(name, constraints, violation):
    solver = Solver()
    solver.set(timeout=10000)
    solver.add(*constraints, violation)
    result = solver.check()
    if result != unsat:
        raise SystemExit(f"{name}: {result}; proof not established")
    print(f"PASS {name}: no counterexample in uint256 integer model")

sale = Int("sale")
fee = sale / 10
prove("royalty rounding and checked arithmetic",
      [sale >= 0, sale <= MAX],
      Or(fee < 0, fee > sale, fee * 10 > sale,
         fee * 10 > MAX, sale - fee * 10 < 0, sale - fee * 10 >= 10,
         sale - fee < 0, (sale - fee) + fee != sale))

price = Int("price")
contribution = price * 15 / 100
prove("15 percent contribution and 85 percent remainder",
      [price >= 0, price <= MAX],
      Or(contribution < 0, contribution > price,
         price - contribution < 0, contribution + price - contribution != price,
         price * 15 - contribution * 100 < 0,
         price * 15 - contribution * 100 >= 100))

funds = Int("funds")
for count in range(6):
    allocated = sum(funds * share / 100 for share in SHARES[:count])
    carry = funds - allocated
    prove(f"reward allocation with {count} eligible winners",
          [funds >= 0, funds <= MAX],
          Or(allocated < 0, allocated > funds, carry < 0,
             allocated + carry != funds))
    if count == 5:
        prove("full ranking rounding residue",
              [funds >= 0, funds <= MAX],
              Or(carry < 0, carry >= 5))
print("Scope: integer formulas only; Solidity, Math.mulDiv, settlement and EVM execution require separate tests.")
