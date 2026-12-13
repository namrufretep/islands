// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IslandsFlexibleLaunch} from "../contracts/IslandsFlexibleLaunch.sol";
import {IslandsFlexibleLaunchBase} from "../contracts/IslandsFlexibleLaunchBase.sol";
import {IslandsFlexibleRewardPool} from "../contracts/IslandsFlexibleRewardPool.sol";

// Exact post-cutover block. Local synthetic funds, owner impersonation and callbacks only.
contract USDCConfiguredForkTest is Test {
 address constant OWNER=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
 address constant COLLECTION=address(bytes20(hex"a974c0e96393c6daf054fe0d7a9f16112eac0c8f"));
 address constant POOL=address(bytes20(hex"0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab"));
 address constant KEY=address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
 address constant USDC=address(bytes20(hex"833589fcd6edb6e08f4c7c32d4f71b54bda02913"));
 address constant BUYER=address(0xABCD1234);
 IslandsFlexibleLaunch nft=IslandsFlexibleLaunch(COLLECTION);
 IslandsFlexibleRewardPool pool=IslandsFlexibleRewardPool(POOL);
 IERC20 usdc=IERC20(USDC);
 function setUp() public {
  string memory url=vm.envOr("ISLANDS_BASE_FORK_URL",string(""));
  if(bytes(url).length==0){vm.skip(true);return;}
  vm.createSelectFork(url,69800641);
  assertEq(block.chainid,8453);
  assertEq(COLLECTION.codehash,hex"fd899dc024f83edb8a568f9ae85fa9202bf7a5fa8789837d4a7892c715265b45");
  assertEq(POOL.codehash,hex"ca9b18fa660d9f8ac46b39f683ed3a0b7ca92bfa56a9c23f6014fba719795c05");
  assertEq(nft.owner(),OWNER);assertEq(nft.discountVerifier(),address(0));
  assertEq(nft.verifierVersion(),5);assertFalse(nft.keyMintEnabled());assertFalse(nft.randomMintEnabled());
  assertEq(nft.issuedCount(),9);assertEq(nft.availableInPool(bytes32(0)),998);assertEq(nft.pendingDraws(),0);
  (bool enabled,uint128 a,uint128 b,uint128 c)=nft.payments(USDC);
  assertTrue(enabled);assertEq(a,70000);assertEq(b,130000);assertEq(c,190000);
  (enabled,,,)=nft.payments(KEY);assertFalse(enabled);
  deal(USDC,BUYER,100_000_000);vm.deal(BUYER,1 ether);
 }
 function open() internal {vm.startPrank(OWNER);nft.setKeyMintEnabled(true);nft.setRandomMintEnabled(true);vm.stopPrank();}
 function testConfiguredDestinationAndClosedGate() public {
  uint256 id=nft.poolTokenAt(bytes32(0),0);(bool listed,string memory uri)=nft.mintOffers(id);assertTrue(listed);
  uint256 a=usdc.balanceOf(OWNER);uint256 b=usdc.balanceOf(POOL);uint256 old=pool.paidPurchases();uint256 keyDebt=pool.liabilities(KEY);
  vm.prank(BUYER);usdc.approve(COLLECTION,190000);
  vm.prank(BUYER);vm.expectRevert();nft.mintWithToken(id,USDC,190000,keccak256(bytes(uri)),BUYER);
  open();
  vm.prank(BUYER);nft.mintWithToken(id,USDC,190000,keccak256(bytes(uri)),BUYER);
  assertEq(nft.ownerOf(id),BUYER);assertEq(nft.issuedCount(),10);assertEq(nft.availableInPool(bytes32(0)),997);
  assertEq(usdc.balanceOf(OWNER)-a,161500);assertEq(usdc.balanceOf(POOL)-b,28500);
  assertEq(pool.paidPurchases(),old+1);assertEq(pool.liabilities(KEY),keyDebt);assertEq(usdc.allowance(BUYER,COLLECTION),0);
  vm.expectRevert();nft.priceForStake(KEY,2,0);
 }
 function random(bytes32 region,uint256 price) internal returns(uint256 id){
  uint256 fee=nft.entropyFee();vm.startPrank(BUYER);usdc.approve(COLLECTION,price);
  id=nft.requestRandomMint{value:fee}(USDC,region,BUYER,price);vm.stopPrank();
 }
 function testConfiguredDiscoveryRefund() public {
  open();uint256 initial=usdc.balanceOf(BUYER);uint256 old=pool.paidPurchases();
  uint256 id=random(bytes32(0),70000);IslandsFlexibleLaunchBase.Draw memory d=nft.getDraw(id);
  vm.warp(uint256(d.expiresAt)+1);nft.expireRandomMint(id);
  assertEq(nft.randomRefunds(BUYER,USDC),70000);
  vm.prank(BUYER);nft.withdrawRandomRefund(USDC);
  assertEq(usdc.balanceOf(BUYER),initial);assertEq(pool.paidPurchases(),old);assertEq(nft.pendingDraws(),0);
 }
 function testConfiguredExpeditionClaim() public {
  open();bytes32 region=keccak256("Europe");
  uint256 old=pool.paidPurchases();uint256 a=usdc.balanceOf(OWNER);uint256 b=usdc.balanceOf(POOL);
  uint256 id=random(region,130000);IslandsFlexibleLaunchBase.Draw memory d=nft.getDraw(id);
  address entropy=nft.entropy();address provider=nft.entropyProvider();
  vm.prank(entropy);nft._entropyCallback(d.sequence,provider,bytes32(uint256(456)));
  uint256 token=nft.allocateRandomMint(id);assertEq(nft.editionRegion(token),region);
  vm.prank(BUYER);nft.claimRandomMint(id,address(0));
  assertEq(nft.ownerOf(token),BUYER);assertEq(usdc.balanceOf(OWNER)-a,110500);assertEq(usdc.balanceOf(POOL)-b,19500);
  assertEq(pool.paidPurchases(),old+1);assertEq(nft.pendingDraws(),0);
 }
}
