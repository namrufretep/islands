// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {MintTestKey,MintFeeKey,MintSenderFeeKey} from "./KeyMintMocks.sol";
import {IslandsRewardPool} from "../contracts/IslandsRewardPool.sol";

contract IslandsRewardPoolTest is Test {
    MintTestKey key;
    IslandsRewardPool pool;
    address creator=address(0xc0);
    address verifier=address(0xc0);
    address[5] ranked=[address(0xa1),address(0xa2),address(0xa3),address(0xa4),address(0xa5)];
    function setUp() public { key=new MintTestKey();pool=new IslandsRewardPool(address(key),address(this),creator,verifier); }
    function purchase(uint256 id,uint256 price) internal { key.mint(address(pool),pool.contribution(price));pool.recordPurchase(id,price); }
    function closeRound() internal { for(uint256 i=1;i<=100;i++)purchase(i,500000 ether); }
    function finalize(address[5] memory addresses) internal { vm.roll(block.number+256);vm.prank(verifier);pool.finalize(1,addresses,keccak256("ranking evidence")); }
    function testRejectOtherVerifier() public {
        vm.expectRevert("Invalid reward configuration");new IslandsRewardPool(address(key),address(this),creator,address(0xc1));
    }
    function testCreatorCannotClaim() public {
        closeRound();finalize(ranked);
        vm.prank(creator);vm.expectRevert("No reward");pool.claim();
    }
    function testExactRoundAndClaim() public {
        for(uint256 i=1;i<100;i++)purchase(i,500000 ether);
        assertEq(pool.openRound(),1);assertEq(pool.paidPurchases(),99);
        purchase(100,500000 ether);assertEq(pool.openRound(),2);
        purchase(101,250000 ether);assertEq(pool.paidPurchases(),101);
        finalize(ranked);
        assertEq(pool.claimable(ranked[0]),4500000 ether);
        assertEq(pool.claimable(ranked[1]),1875000 ether);
        assertEq(pool.claimable(ranked[2]),750000 ether);
        assertEq(pool.claimable(ranked[3]),225000 ether);
        assertEq(pool.claimable(ranked[4]),150000 ether);
        vm.prank(ranked[0]);pool.claim();
        assertEq(key.balanceOf(ranked[0]),4500000 ether);
        assertEq(key.balanceOf(address(pool)),pool.liabilities());
        vm.expectRevert();vm.prank(ranked[0]);pool.claim();
        vm.expectRevert();vm.prank(verifier);pool.finalize(1,ranked,keccak256("again"));
    }
    function testInvalidPurchasesAndRankings() public {
        vm.expectRevert();pool.recordPurchase(1,100 ether);
        purchase(1,100 ether);
        vm.expectRevert();pool.recordPurchase(1,100 ether);
        vm.expectRevert();vm.prank(address(0xdead));pool.recordPurchase(2,100 ether);
        for(uint256 i=2;i<=100;i++)purchase(i,100 ether);
        vm.expectRevert();vm.prank(verifier);pool.finalize(1,ranked,keccak256("too early"));
        vm.roll(block.number+256);
        address[5] memory bad=ranked;bad[0]=creator;
        vm.expectRevert();vm.prank(verifier);pool.finalize(1,bad,keccak256("creator"));
        bad=ranked;bad[1]=bad[0];
        vm.expectRevert();vm.prank(verifier);pool.finalize(1,bad,keccak256("duplicate"));
        vm.expectRevert();pool.finalize(1,ranked,keccak256("unauthorized"));
    }
    function testEmptySlotsCarryForward() public {
        closeRound();address[5] memory few;few[0]=ranked[0];
        finalize(few);
        (uint256 funds,,,)=pool.rounds(2);
        assertEq(funds,3000000 ether);assertEq(pool.liabilities(),7500000 ether);
    }
    function testTaxedRewardClaimRetainsEntireEntitlement() public {
        closeRound();finalize(ranked);
        uint256 prize=pool.claimable(ranked[0]);uint256 liabilities=pool.liabilities();
        MintFeeKey taxed=new MintFeeKey();vm.etch(address(key),address(taxed).code);
        vm.prank(ranked[0]);vm.expectRevert("Incomplete reward");pool.claim();
        assertEq(pool.claimable(ranked[0]),prize);assertEq(pool.liabilities(),liabilities);
        assertEq(key.balanceOf(ranked[0]),0);assertEq(key.balanceOf(address(pool)),liabilities);
    }
    function testSenderTaxRewardClaimCannotConsumeOthersPrizes() public {
        closeRound();finalize(ranked);
        uint256 prize=pool.claimable(ranked[0]);uint256 liabilities=pool.liabilities();
        MintSenderFeeKey taxed=new MintSenderFeeKey();vm.etch(address(key),address(taxed).code);
        vm.prank(ranked[0]);vm.expectRevert("Incomplete reward");pool.claim();
        assertEq(pool.claimable(ranked[0]),prize);assertEq(pool.liabilities(),liabilities);
        assertEq(key.balanceOf(address(pool)),liabilities);
    }
    // Independent quotient/remainder reference avoids overflowing price*15.
    function testFuzzContributionFullWidth(uint256 amount) public view {
        uint256 expected=(amount/100)*15+((amount%100)*15)/100;
        uint256 actual=pool.contribution(amount);
        assertEq(actual,expected);
        assertLe(actual,amount);
        assertEq((amount-actual)+actual,amount);
    }
    function testContributionBoundaries() public view {
        uint256 max=type(uint256).max;
        uint256[9] memory values=[uint256(0),1,6,7,99,100,101,max-1,max];
        for(uint256 i;i<values.length;i++){
            uint256 n=values[i];
            assertEq(pool.contribution(n),(n/100)*15+((n%100)*15)/100);
        }
    }
    function testFuzzContribution(uint128 amount) public view { assertEq(pool.contribution(amount),uint256(amount)*15/100); }

    function testLargeRoundAllocationsAndClaimsMatchIndependentReference() public {
        uint256 price=type(uint256).max;
        purchase(1,price);
        for(uint256 i=2;i<=100;i++)purchase(i,1);
        uint256 funds=(price/100)*15+((price%100)*15)/100;
        assertEq(pool.liabilities(),funds);
        finalize(ranked);
        uint256[5] memory shares=[uint256(60),25,10,3,2];
        uint256 allocated;
        for(uint256 i=0;i<5;i++){
            uint256 expected=(funds/100)*shares[i]+((funds%100)*shares[i])/100;
            assertEq(pool.claimable(ranked[i]),expected);
            allocated+=expected;
            vm.prank(ranked[i]);pool.claim();
            assertEq(key.balanceOf(ranked[i]),expected);
        }
        (uint256 carried,,,)=pool.rounds(2);
        assertEq(carried,funds-allocated);
        assertEq(pool.liabilities(),carried);
        assertEq(key.balanceOf(address(pool)),carried);
        assertLt(carried,5);
    }
    function testUnsolicitedBalancesDoNotBlockClaimsOrBecomeLiabilities() public {
        closeRound();finalize(ranked);
        uint256 donation=19 ether;
        uint256 prior=7 ether;
        key.mint(address(pool),donation);key.mint(ranked[0],prior);
        uint256 entitlement=pool.claimable(ranked[0]);
        uint256 beforeLiabilities=pool.liabilities();
        vm.prank(ranked[0]);pool.claim();
        assertEq(key.balanceOf(ranked[0]),prior+entitlement);
        assertEq(pool.liabilities(),beforeLiabilities-entitlement);
        assertEq(key.balanceOf(address(pool)),pool.liabilities()+donation);
        assertEq(pool.claimable(ranked[0]),0);
    }
}
