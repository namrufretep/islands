// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IslandsFees} from "../contracts/IslandsFees.sol";

contract IslandsFeeBoundaryTest is Test {
    function testRoyaltyUint256Boundaries() public pure {
        uint256 max=type(uint256).max;
        uint256[9] memory values=[uint256(0),1,9,10,11,99,100,max-1,max];
        for(uint256 i;i<values.length;i++){
            uint256 sale=values[i];
            uint256 fee=IslandsFees.royalty(sale);
            assertEq(fee,(sale-sale%10)/10);
            assertLe(fee*10,sale);
            assertLt(sale-fee*10,10);
            assertEq(sale-fee+fee,sale);
        }
    }
    function testFuzzRoyaltyFullWidth(uint256 sale) public pure {
        uint256 fee=IslandsFees.royalty(sale);
        assertLe(fee,sale);
        assertLe(fee*10,sale);
        assertEq(sale-fee*10,sale%10);
        assertLt(sale-fee*10,10);
        assertEq(sale-fee+fee,sale);
    }
}
