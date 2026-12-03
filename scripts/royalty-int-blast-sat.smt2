; Supplemental controls for exact 256-bit unsigned arithmetic.
(set-logic QF_BV)
(declare-fun sale () (_ BitVec 256))
(define-fun fee () (_ BitVec 256) (bvudiv sale (_ bv10 256)))
(assert (bvugt (bvsub sale (bvmul fee (_ bv10 256))) (_ bv8 256)))
(check-sat)
