// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {Islands} from "../contracts/Islands.sol";
import {IslandsMarketEscrow} from "../contracts/IslandsMarketEscrow.sol";
import {MintTestKey,MintFeeKey,MintSenderFeeKey} from "./KeyMintMocks.sol";

contract IslandsMarketEscrowTest is Test {
    address constant KEY=address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
    address constant CREATOR=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
    address alice=address(0xA11CE);
    address bob=address(0xB0B);
    Islands nft; IslandsMarketEscrow market; MintTestKey key;
    function setUp() public {
        vm.chainId(8453);vm.warp(1000);
        MintTestKey template=new MintTestKey();vm.etch(KEY,address(template).code);key=MintTestKey(KEY);
        nft=new Islands();market=new IslandsMarketEscrow(address(nft));
        vm.startPrank(CREATOR);nft.issue(alice,1,"ipfs://one");nft.issue(bob,2,"ipfs://two");vm.stopPrank();
        key.mint(alice,1000000 ether);key.mint(bob,2000000 ether);
        vm.startPrank(alice);nft.setApprovalForAll(address(market),true);key.approve(address(market),type(uint256).max);vm.stopPrank();
        vm.startPrank(bob);nft.setApprovalForAll(address(market),true);key.approve(address(market),type(uint256).max);vm.stopPrank();
    }
    function offer() internal returns(uint256){vm.prank(alice);return market.offerSwap(bob,1,2,block.timestamp+100);}
    function testMakerPaysOnlyAtOffer() public {
        uint256 id=offer();assertEq(market.escrowLiabilities(),25000 ether);assertEq(key.balanceOf(alice),975000 ether);
        vm.prank(alice);key.approve(address(market),0);
        vm.prank(bob);market.acceptSwap(id);
        assertEq(key.balanceOf(alice),975000 ether);assertEq(key.balanceOf(bob),1975000 ether);
        assertEq(key.balanceOf(CREATOR),50000 ether);assertEq(market.escrowLiabilities(),0);assertEq(key.balanceOf(address(market)),0);
        assertEq(nft.ownerOf(1),bob);assertEq(nft.ownerOf(2),alice);
        vm.prank(bob);vm.expectRevert();market.acceptSwap(id);
    }
    function testCancelAndWithdrawExactlyOnce() public {
        uint256 id=offer();
        vm.prank(bob);vm.expectRevert();market.cancelSwap(id);
        vm.prank(alice);market.cancelSwap(id);
        assertEq(market.refunds(alice),25000 ether);assertEq(market.escrowLiabilities(),25000 ether);
        vm.prank(alice);market.withdrawRefund();
        assertEq(key.balanceOf(alice),1000000 ether);assertEq(market.escrowLiabilities(),0);
        vm.prank(alice);vm.expectRevert();market.withdrawRefund();
    }
    function testExpiredOfferPermissionlessReleaseToMakerOnly() public {
        uint256 id=offer();vm.warp(block.timestamp+101);
        vm.prank(bob);vm.expectRevert();market.acceptSwap(id);
        vm.prank(bob);market.cancelSwap(id);
        assertEq(market.refunds(alice),25000 ether);assertEq(market.refunds(bob),0);
    }
    function testRejectedTransferRollsBackEscrowAndTakerFee() public {
        uint256 id=offer();
        vm.prank(bob);nft.setApprovalForAll(address(market),false);
        vm.prank(bob);vm.expectRevert();market.acceptSwap(id);
        assertEq(market.escrowLiabilities(),25000 ether);assertEq(key.balanceOf(address(market)),25000 ether);
        assertEq(key.balanceOf(bob),2000000 ether);assertEq(key.balanceOf(CREATOR),0);
        vm.prank(alice);market.cancelSwap(id);vm.prank(alice);market.withdrawRefund();
        assertEq(key.balanceOf(alice),1000000 ether);
    }
    function testFeeTokenCannotUnderfundEscrow() public {
        MintFeeKey taxed=new MintFeeKey();vm.etch(KEY,address(taxed).code);
        vm.prank(alice);vm.expectRevert("Inexact payment");market.offerSwap(bob,1,2,block.timestamp+100);
        assertEq(market.escrowLiabilities(),0);assertEq(market.nextSwap(),0);
    }
    function testSenderFeeCannotOverchargeMaker() public {
        MintSenderFeeKey taxed=new MintSenderFeeKey();vm.etch(KEY,address(taxed).code);
        vm.prank(alice);vm.expectRevert("Inexact payment");market.offerSwap(bob,1,2,block.timestamp+100);
        assertEq(market.escrowLiabilities(),0);assertEq(key.balanceOf(alice),1000000 ether);
    }
    function testSaleRoyalty() public {
        vm.prank(alice);market.list(1,500000 ether,block.timestamp+100);
        vm.prank(bob);market.buy(1,alice,500000 ether);
        assertEq(nft.ownerOf(1),bob);assertEq(key.balanceOf(alice),1450000 ether);assertEq(key.balanceOf(bob),1500000 ether);
        assertEq(key.balanceOf(address(bytes20(hex"69d77152842eff2642af99cde5b8513e7c77b1b3"))),50000 ether);
    }
    function testTwoOffersRefundAndSettlementRemainSolvent() public {
        uint256 a=offer();uint256 b=offer();
        vm.prank(alice);market.cancelSwap(a);
        vm.prank(bob);market.acceptSwap(b);
        assertEq(key.balanceOf(address(market)),market.escrowLiabilities());assertEq(market.refunds(alice),25000 ether);
        vm.prank(alice);market.withdrawRefund();
        assertEq(market.escrowLiabilities(),0);assertEq(key.balanceOf(address(market)),0);
    }
}
