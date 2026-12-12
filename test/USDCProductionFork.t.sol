// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {FlexibleProductionForkTest} from "./FlexibleProductionFork.t.sol";
import {IslandsFlexibleLaunchBase} from "../contracts/IslandsFlexibleLaunchBase.sol";

// Local fork only. No real USDC, wallet signature or broadcast.
// Prices are test fixtures, not a decision to activate production prices.
contract USDCProductionForkTest is FlexibleProductionForkTest {
 address constant USDC=address(bytes20(hex"833589fcd6edb6e08f4c7c32d4f71b54bda02913"));
 IERC20 usdc=IERC20(USDC);
 uint128 constant DISCOVERY=500_000;
 uint128 constant EXPEDITION=900_000;
 uint128 constant DESTINATION=1_500_000;

 function enableUSDC() internal {
  assertGt(USDC.code.length,0);
  assertEq(IERC20Metadata(USDC).decimals(),6);
  assertEq(IERC20Metadata(USDC).symbol(),"USDC");
  vm.prank(OWNER);nft.configurePayment(USDC,true,DISCOVERY,EXPEDITION,DESTINATION);
  deal(USDC,BUYER,100_000_000);
 }
 function disableKEY() internal {
  vm.prank(OWNER);nft.configurePayment(KEY,false,350000 ether,600000 ether,1000000 ether);
 }

 function testUSDCExactDestinationAndRewards() public {
  enableUSDC();disableKEY();
  uint256 id=nft.poolTokenAt(bytes32(0),0);
  (bool listed,string memory uri)=nft.mintOffers(id);assertTrue(listed);
  uint256 a=usdc.balanceOf(OWNER);uint256 b=usdc.balanceOf(POOL);
  uint256 buyerBefore=usdc.balanceOf(BUYER);
  vm.startPrank(BUYER);
  assertTrue(usdc.approve(COLLECTION,DESTINATION));
  nft.mintWithToken(id,USDC,DESTINATION,keccak256(bytes(uri)),BUYER);
  vm.stopPrank();
  assertEq(nft.ownerOf(id),BUYER);
  assertEq(buyerBefore-usdc.balanceOf(BUYER),DESTINATION);
  assertEq(usdc.balanceOf(OWNER)-a,1_275_000);
  assertEq(usdc.balanceOf(POOL)-b,225_000);
  assertEq(pool.liabilities(USDC),225_000);
  assertEq(pool.paidPurchases(),1);
  assertEq(usdc.allowance(BUYER,COLLECTION),0);
  vm.expectRevert();nft.priceForStake(KEY,2,0);
 }

 function testUSDCDiscoveryRefund() public {
  enableUSDC();
  uint256 initial=usdc.balanceOf(BUYER);
  uint256 fee=nft.entropyFee();
  vm.startPrank(BUYER);
  usdc.approve(COLLECTION,DISCOVERY);
  uint256 id=nft.requestRandomMint{value:fee}(USDC,bytes32(0),BUYER,DISCOVERY);
  vm.stopPrank();
  assertEq(nft.escrowed(USDC),DISCOVERY);
  IslandsFlexibleLaunchBase.Draw memory draw=nft.getDraw(id);
  vm.warp(uint256(draw.expiresAt)+1);nft.expireRandomMint(id);
  assertEq(nft.randomRefunds(BUYER,USDC),DISCOVERY);
  vm.prank(BUYER);nft.withdrawRandomRefund(USDC);
  assertEq(usdc.balanceOf(BUYER),initial);
  assertEq(nft.escrowed(USDC),0);assertEq(pool.paidPurchases(),0);
 }

 function testUSDCExpeditionAndLegacyKEYClaim() public {
  // Existing paid KEY claim must survive the payment migration.
  uint256 old=request(bytes32(0),350000 ether);
  IslandsFlexibleLaunchBase.Draw memory d=nft.getDraw(old);
  vm.prank(nft.entropy());nft._entropyCallback(d.sequence,nft.entropyProvider(),bytes32(uint256(123)));
  uint256 oldToken=nft.allocateRandomMint(old);
  enableUSDC();disableKEY();
  vm.prank(BUYER);nft.claimRandomMint(old,address(0));
  assertEq(nft.ownerOf(oldToken),BUYER);
  assertEq(pool.liabilities(KEY),52500 ether);
  uint256 a=usdc.balanceOf(OWNER);uint256 b=usdc.balanceOf(POOL);
  uint256 fee=nft.entropyFee();
  vm.startPrank(BUYER);
  usdc.approve(COLLECTION,EXPEDITION);
  uint256 id=nft.requestRandomMint{value:fee}(USDC,REGION,BUYER,EXPEDITION);
  vm.stopPrank();
  d=nft.getDraw(id);
  vm.prank(nft.entropy());nft._entropyCallback(d.sequence,nft.entropyProvider(),bytes32(uint256(456)));
  uint256 token=nft.allocateRandomMint(id);
  assertEq(nft.editionRegion(token),REGION);
  vm.prank(BUYER);nft.claimRandomMint(id,address(0));
  assertEq(nft.ownerOf(token),BUYER);
  assertEq(usdc.balanceOf(OWNER)-a,765_000);
  assertEq(usdc.balanceOf(POOL)-b,135_000);
  assertEq(pool.liabilities(KEY),52500 ether);
  assertEq(pool.liabilities(USDC),135_000);
  assertEq(pool.paidPurchases(),2);
 }
}
