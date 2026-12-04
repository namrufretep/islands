// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IslandsFees} from "../contracts/IslandsFees.sol";

/// Local long-division lemma, not by itself a full-width EVM proof.
/// A separate integer induction lifts 64 hexadecimal digits to every uint256.
contract IslandsRoyaltyDigitProof {
    function checkDigitTransition(uint8 previousRemainder,uint8 digit) public pure {
        if(previousRemainder>=10 || digit>=16) return;
        uint256 step=uint256(previousRemainder)*16+uint256(digit);
        uint256 quotientDigit=IslandsFees.royalty(step);
        assert(quotientDigit<16);
        assert(quotientDigit*10<=step);
        uint256 remainder=step-quotientDigit*10;
        assert(remainder<10);
        assert(quotientDigit*10+remainder==step);
    }
}
