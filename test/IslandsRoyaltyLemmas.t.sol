// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IslandsFees} from "../contracts/IslandsFees.sol";

/// Supplemental symbolic lemmas. Every sale is a full-width unconstrained uint256.
/// Each assertion has its own solver query. The original combined check remains mandatory.
contract IslandsRoyaltyLemmas {
    function checkRoyaltyDefinition(uint256 sale) public pure {
        assert(IslandsFees.royalty(sale)==sale/10);
    }
    function checkRoyaltyBound(uint256 sale) public pure {
        assert(IslandsFees.royalty(sale)<=sale);
    }
    function checkRoyaltyMultiplicationSafe(uint256 sale) public pure {
        assert(IslandsFees.royalty(sale)<=type(uint256).max/10);
    }
    function checkRoyaltyFloor(uint256 sale) public pure {
        uint256 fee=IslandsFees.royalty(sale);
        assert(fee*10<=sale);
    }
    function checkRoyaltyRemainder(uint256 sale) public pure {
        uint256 fee=IslandsFees.royalty(sale);
        assert(sale-fee*10<10);
    }
    function checkRoyaltyConservation(uint256 sale) public pure {
        uint256 fee=IslandsFees.royalty(sale);
        assert((sale-fee)+fee==sale);
    }
}
