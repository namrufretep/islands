"""Supplemental exact integer checks for OpenZeppelin modular inverse rationale.
Not a Solidity execution proof or security audit."""
from itertools import chain
for d in range(1,16,2):
    seed=(3*d)^2
    assert (d*seed)%16==1, d
    print(f"PASS odd residue {d}: inverse seed {seed%16}")
# General identity: 1 - d*u*(2-d*u) = (1-d*u)^2. If the RHS base
# is divisible by 2**k then its square is divisible by 2**(2*k).
# The following additionally checks representative full-width values.
for d in chain(range(1,256,2),[25,(1<<128)+1,(1<<255)-1,(1<<256)-1]):
    u=((3*d)^2)%16
    bits=4
    for _ in range(6):
        bits*=2
        u=(u*(2-d*u))%(1<<bits)
        assert (d*u)%(1<<bits)==1,(d,bits)
    assert bits==256
print("PASS: eight seed residues and six Newton lifts on representative denominators.")
