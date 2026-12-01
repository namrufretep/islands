// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IslandsFees} from "../contracts/IslandsFees.sol";

/// Independent symbolic/fuzz harness; uses the actual fee library, not copied logic.
/// Does not model transfers, oracle callbacks, or the staking verification service.
contract IslandsFeeProperties {
    function checkDiscountTiers(uint256 count) public pure {
        uint256 expected;
        if(count>=1) expected+=500;
        if(count>=5) expected+=500;
        if(count>=15) expected+=500;
        if(count>=30) expected+=500;
        if(count>=50) expected+=500;
        assert(IslandsFees.discountBps(count)==expected);
        assert(expected<=2500);
    }
    function checkDiscountMonotonic(uint256 a,uint256 b) public pure {
        if(a<=b) assert(IslandsFees.discountBps(a)<=IslandsFees.discountBps(b));
    }
    function checkRoyalty(uint256 sale) public pure {
        uint256 fee=IslandsFees.royalty(sale);
        assert(fee<=sale);
        assert(fee*10<=sale);
        assert(sale-fee*10<10);
        assert((sale-fee)+fee==sale);
    }
}
