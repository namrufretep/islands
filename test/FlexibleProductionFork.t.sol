// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IslandsFlexibleLaunch} from "../contracts/IslandsFlexibleLaunch.sol";
import {IslandsFlexibleLaunchBase} from "../contracts/IslandsFlexibleLaunchBase.sol";
import {IslandsFlexibleRewardPool} from "../contracts/IslandsFlexibleRewardPool.sol";

/// Local fork of the exact production deployment. No broadcast or real payment.
/// Synthetic balances, local owner impersonation and a synthetic signer are used.
contract FlexibleProductionForkTest is Test {
 address constant OWNER=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
 address constant KEY=address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
 address constant COLLECTION=address(bytes20(hex"a974c0e96393c6daf054fe0d7a9f16112eac0c8f"));
 address constant POOL=address(bytes20(hex"0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab"));
 address constant SIGNER=address(bytes20(hex"74276eeeb92f1bc63f3ae7289e4041c61ba781b4"));
 address constant BUYER=address(0xABCD1234);
 bytes32 constant REGION=keccak256("Europe");
 uint256 constant AT=66037533;
 IslandsFlexibleLaunch nft=IslandsFlexibleLaunch(COLLECTION);
 IERC20 key=IERC20(KEY);
 IslandsFlexibleRewardPool pool=IslandsFlexibleRewardPool(POOL);
 function setUp() public {
  string memory url=vm.envOr("ISLANDS_BASE_FORK_URL",string(""));
  if(bytes(url).length==0){vm.skip(true);return;}
  vm.createSelectFork(url,AT);
  assertEq(block.chainid,8453);
  assertEq(COLLECTION.codehash,hex"fd899dc024f83edb8a568f9ae85fa9202bf7a5fa8789837d4a7892c715265b45");
  assertEq(POOL.codehash,hex"ca9b18fa660d9f8ac46b39f683ed3a0b7ca92bfa56a9c23f6014fba719795c05");
  assertEq(KEY.codehash,hex"ba51b1b04be09239826773340c718adef2daa97c73c1f4b6d358a8e0ce69190d");
  assertEq(nft.owner(),OWNER);assertEq(nft.discountVerifier(),SIGNER);
  assertEq(nft.verifierVersion(),2);assertFalse(nft.keyMintEnabled());assertFalse(nft.randomMintEnabled());
  assertEq(nft.availableInPool(bytes32(0)),1008);assertEq(nft.pendingDraws(),0);assertEq(pool.paidPurchases(),0);
  deal(KEY,BUYER,200000000 ether);vm.deal(BUYER,1 ether);
  vm.startPrank(OWNER);nft.setKeyMintEnabled(true);nft.setRandomMintEnabled(true);vm.stopPrank();
 }
 function buy(uint256 id,uint256 price) internal {
  (bool listed,string memory uri)=nft.mintOffers(id);assertTrue(listed);
  vm.startPrank(BUYER);assertTrue(key.approve(COLLECTION,price));
  nft.mintWithToken(id,KEY,price,keccak256(bytes(uri)),BUYER);vm.stopPrank();
  assertEq(nft.ownerOf(id),BUYER);assertEq(key.allowance(BUYER,COLLECTION),0);
 }
 function testCreatorIssueDoesNotCountAsPaidMint() public {
  uint256 id=nft.poolTokenAt(bytes32(0),0);
  bytes32 region=nft.editionRegion(id);
  uint256 regionBefore=nft.availableInPool(region);
  uint256 ownerBalance=key.balanceOf(OWNER);
  uint256 poolBalance=key.balanceOf(POOL);
  uint256 liabilities=pool.liabilities(KEY);
  uint256 issued=nft.issuedCount();
  (bool listed,string memory uri)=nft.mintOffers(id);assertTrue(listed);
  vm.prank(BUYER);vm.expectRevert();nft.issue(OWNER,id,uri);
  vm.prank(OWNER);nft.issue(OWNER,id,uri);
  assertEq(nft.ownerOf(id),OWNER);assertEq(nft.tokenURI(id),uri);
  assertEq(nft.issuedCount(),issued+1);assertEq(nft.availableInPool(bytes32(0)),1007);
  assertEq(nft.availableInPool(region),regionBefore-1);
  assertEq(pool.paidPurchases(),0);assertEq(pool.openRound(),1);
  assertEq(key.balanceOf(OWNER),ownerBalance);assertEq(key.balanceOf(POOL),poolBalance);
  assertEq(pool.liabilities(KEY),liabilities);assertFalse(pool.countedToken(id));
  (bool stillListed,)=nft.mintOffers(id);assertFalse(stillListed);
 }
 function testActualDestinationAndExactReward() public {
  uint256 a=key.balanceOf(OWNER);uint256 b=key.balanceOf(POOL);
  uint256 id=nft.poolTokenAt(bytes32(0),0);buy(id,1000000 ether);
  assertEq(key.balanceOf(OWNER)-a,850000 ether);assertEq(key.balanceOf(POOL)-b,150000 ether);
  assertEq(pool.paidPurchases(),1);assertEq(pool.liabilities(KEY),150000 ether);assertEq(nft.availableInPool(bytes32(0)),1007);
 }
 function testActualDiscountSignatureWithLocalTestSignerOnly() public {
  // Deterministic local-only test signer. Avoid existing deployed or delegated accounts.
  uint256 secret;address localSigner;
  for(uint256 i=0;i<16;i++){secret=uint256(keccak256(abi.encode('ISLANDS local fork signature rehearsal only',i)))%0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364140+1;localSigner=vm.addr(secret);if(localSigner.code.length==0&&localSigner!=OWNER&&localSigner!=SIGNER&&localSigner!=BUYER)break;}
  assertEq(localSigner.code.length,0);vm.prank(OWNER);nft.setDiscountVerifier(localSigner);assertEq(nft.discountVerifier(),localSigner);
  uint256 id=nft.poolTokenAt(bytes32(0),0);(bytes32 metadata,)=nft.editions(id);
  IslandsFlexibleLaunchBase.MintQuote memory q=IslandsFlexibleLaunchBase.MintQuote(BUYER,BUYER,KEY,id,1000000 ether,50,block.number-1,block.timestamp,block.timestamp+60,nft.quoteNonces(BUYER),nft.verifierVersion(),metadata);
  bytes32 digest=nft.quoteDigest(q);
  (uint8 v,bytes32 r,bytes32 s)=vm.sign(secret,digest);bytes memory signature=abi.encodePacked(r,s,v);
  assertEq(ecrecover(digest,v,r,s),localSigner,'Local signature recovery failed');
  assertEq(nft.quoteDigest(q),digest,'Quote digest changed');
  uint256 a=key.balanceOf(OWNER);uint256 b=key.balanceOf(POOL);
  vm.startPrank(BUYER);key.approve(COLLECTION,750000 ether);nft.mintWithStakingQuote(q,signature,750000 ether);
  vm.expectRevert();nft.mintWithStakingQuote(q,signature,750000 ether);vm.stopPrank();
  assertEq(nft.ownerOf(id),BUYER);assertEq(nft.quoteNonces(BUYER),q.nonce+1);
  assertEq(key.balanceOf(OWNER)-a,637500 ether);assertEq(key.balanceOf(POOL)-b,112500 ether);
 }
 function request(bytes32 region,uint256 price) internal returns(uint256 id) {
  uint256 fee=nft.entropyFee();assertGt(fee,0);
  vm.startPrank(BUYER);key.approve(COLLECTION,price);
  id=nft.requestRandomMint{value:fee}(KEY,region,BUYER,price);vm.stopPrank();
  assertEq(nft.entropyRequestStatus(id),1);assertEq(nft.escrowed(KEY),price);assertEq(pool.paidPurchases(),0);
 }
 function testActualDiscoveryPythRequestAndRefund() public {
  uint256 initial=key.balanceOf(BUYER);
  uint256 id=request(bytes32(0),350000 ether);
  IslandsFlexibleLaunchBase.Draw memory draw=nft.getDraw(id);
  vm.warp(uint256(draw.expiresAt)+1);nft.expireRandomMint(id);
  assertEq(nft.randomRefunds(BUYER,KEY),350000 ether);
  vm.prank(BUYER);nft.withdrawRandomRefund(KEY);
  assertEq(key.balanceOf(BUYER),initial);assertEq(nft.escrowed(KEY),0);assertEq(nft.pendingDraws(),0);
  assertEq(nft.availableInPool(bytes32(0)),1008);assertEq(pool.paidPurchases(),0);
 }
 function testActualExpeditionRequestAndSimulatedCallback() public {
  uint256 a=key.balanceOf(OWNER);uint256 b=key.balanceOf(POOL);
  uint256 beforeRegion=nft.availableInPool(REGION);
  uint256 id=request(REGION,600000 ether);
  IslandsFlexibleLaunchBase.Draw memory draw=nft.getDraw(id);
  // Real Pyth request above; local impersonation below is NOT a real oracle callback.
  address entropy=nft.entropy();address provider=nft.entropyProvider();
  vm.prank(entropy);nft._entropyCallback(draw.sequence,provider,bytes32(uint256(123)));
  assertTrue(nft.getDraw(id).ready);
  uint256 tokenId=nft.allocateRandomMint(id);assertEq(nft.editionRegion(tokenId),REGION);
  vm.prank(BUYER);nft.claimRandomMint(id,address(0));
  assertEq(nft.ownerOf(tokenId),BUYER);assertEq(nft.availableInPool(REGION),beforeRegion-1);
  assertEq(key.balanceOf(OWNER)-a,510000 ether);assertEq(key.balanceOf(POOL)-b,90000 ether);
  assertEq(nft.escrowed(KEY),0);assertEq(pool.paidPurchases(),1);
 }
 function testActualHundredPurchasesAndFiveRewardClaims() public {
  uint256 a=key.balanceOf(OWNER);uint256 b=key.balanceOf(POOL);
  for(uint256 i;i<100;i++){buy(nft.poolTokenAt(bytes32(0),0),1000000 ether);}
  uint256 pot=15000000 ether;
  assertEq(key.balanceOf(OWNER)-a,85000000 ether);assertEq(key.balanceOf(POOL)-b,pot);
  assertEq(pool.paidPurchases(),100);assertEq(pool.openRound(),2);assertEq(pool.funds(1,KEY),pot);
  address[] memory winners=new address[](5);
  for(uint256 i;i<5;i++){winners[i]=address(uint160(0x1000+i));}
  vm.roll(block.number+256);vm.prank(OWNER);pool.finalize(1,winners,keccak256("synthetic local ranking, not production evidence"));
  uint256[5] memory shares=[uint256(6000),2500,1000,300,200];
  for(uint256 i;i<5;i++){uint256 initial=key.balanceOf(winners[i]);uint256 expected=pot*shares[i]/10000;
   assertEq(pool.claimable(winners[i],KEY),expected);vm.prank(winners[i]);pool.claim(KEY);
   assertEq(key.balanceOf(winners[i])-initial,expected);assertEq(pool.claimable(winners[i],KEY),0);
  }
  assertEq(pool.liabilities(KEY),0);assertEq(key.balanceOf(POOL),b);assertEq(nft.availableInPool(bytes32(0)),908);
 }
}
