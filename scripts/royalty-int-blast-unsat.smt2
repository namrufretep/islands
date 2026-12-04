; Supplemental controls for exact 256-bit unsigned arithmetic.
(set-logic QF_BV)
(declare-fun sale () (_ BitVec 256))
(define-fun fee () (_ BitVec 256) (bvudiv sale (_ bv10 256)))
(assert (bvugt fee sale))
(check-sat)
