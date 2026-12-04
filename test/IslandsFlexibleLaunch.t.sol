// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IslandsFlexibleLaunch} from "../contracts/IslandsFlexibleLaunch.sol";
import {IslandsFlexibleLaunchBase} from "../contracts/IslandsFlexibleLaunchBase.sol";
import {IslandsFlexibleRewardPool} from "../contracts/IslandsFlexibleRewardPool.sol";
import {IslandsRewardLaunchBase} from "../contracts/IslandsRewardLaunchBase.sol";
import {MockRewardEntropy} from "./IslandsRewardRandomMint.t.sol";
import {MintTestKey,MintFeeKey} from "./KeyMintMocks.sol";
contract FlexibleLaunchTest is Test {
 address constant CREATOR=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
 address constant KEY=address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
 address constant ALICE=address(0xA11CE);
 address constant BOB=address(0xB0B);
 uint256 constant FEE=0.000005 ether;
 bytes32 constant REGION=keccak256("Europe");
 IslandsFlexibleLaunch nft; MintTestKey key; MintTestKey alt; MockRewardEntropy entropy;
 function setUp() public {
  vm.chainId(8453);vm.roll(1000);vm.warp(1000);
  MintTestKey template=new MintTestKey();vm.etch(KEY,address(template).code);key=MintTestKey(KEY);
  alt=new MintTestKey();nft=new IslandsFlexibleLaunch();entropy=new MockRewardEntropy();
  key.mint(ALICE,10000000 ether);alt.mint(ALICE,10000000);
  vm.deal(ALICE,1 ether);
  vm.startPrank(ALICE);key.approve(address(nft),type(uint256).max);alt.approve(address(nft),type(uint256).max);vm.stopPrank();
 }
 function batch(uint256 first,uint256 count) internal pure returns(IslandsFlexibleLaunchBase.IslandBatch[] memory a){
  a=new IslandsFlexibleLaunchBase.IslandBatch[](count);
  for(uint256 i;i<count;i++)a[i]=IslandsFlexibleLaunchBase.IslandBatch(first+i,REGION,bytes32(first+i),bytes32(first+i+100));
 }
 function setupInventory() internal {
  vm.startPrank(CREATOR);nft.registerIslandBatch(batch(1,2));nft.configurePayment(address(alt),true,1000,2000,3000);nft.configureRandomness(address(entropy),entropy.PROVIDER(),500000);nft.setKeyMintEnabled(true);nft.setRandomMintEnabled(true);vm.stopPrank();
 }
 function metadataHash(uint256 id) internal view returns(bytes32){return keccak256(bytes(nft.editionMetadataURI((id+1)/2,id%2==0)));}
 function testDefaultsAndCodeSize() public view {
  assertFalse(nft.keyMintEnabled());assertFalse(nft.randomMintEnabled());
  assertEq(nft.priceForStake(KEY,0,0),350000 ether);assertEq(nft.priceForStake(KEY,1,0),600000 ether);assertEq(nft.priceForStake(KEY,2,0),1000000 ether);
  assertEq(nft.priceForStake(KEY,2,50),750000 ether);
  assertLe(address(nft).code.length,24576);assertLe(address(nft.rewardPool()).code.length,24576);assertLe(type(IslandsFlexibleLaunch).creationCode.length,49152);
 }
 function testNativeBatchRegisters32Editions() public {
  vm.prank(CREATOR);nft.registerIslandBatch(batch(1,16));
  assertEq(nft.availableInPool(bytes32(0)),32);assertEq(nft.availableInPool(REGION),32);assertEq(nft.issuedCount(),0);
  for(uint256 i=1;i<=32;i++){(bool listed,string memory uri)=nft.mintOffers(i);assertTrue(listed);assertEq(keccak256(bytes(uri)),metadataHash(i));assertTrue(nft.randomEligible(i));}
 }
 function testBatchRevertsWholeTransaction() public {
  IslandsFlexibleLaunchBase.IslandBatch[] memory a=batch(1,2);a[1].southImageSha256=bytes32(0);
  vm.prank(CREATOR);vm.expectRevert();nft.registerIslandBatch(a);
  assertEq(nft.availableInPool(bytes32(0)),0);(bytes32 h,)=nft.editions(1);assertEq(h,bytes32(0));
 }
 function testLiveRepricingAndExactBuyerPrice() public {
  setupInventory();
  vm.prank(CREATOR);nft.configurePayment(KEY,true,400000 ether,700000 ether,1200000 ether);
  bytes32 h=metadataHash(1);
  vm.prank(ALICE);vm.expectRevert(bytes4(keccak256("ErrPriceChanged()")));nft.mintWithToken(1,KEY,1000000 ether,h,ALICE);
  vm.prank(ALICE);nft.mintWithToken(1,KEY,1200000 ether,h,ALICE);
  assertEq(key.balanceOf(CREATOR),1020000 ether);assertEq(key.balanceOf(address(nft.rewardPool())),180000 ether);
  assertEq(nft.ownerOf(1),ALICE);assertEq(nft.availableInPool(bytes32(0)),3);
 }
 function testAlternativePaymentAndNoAutomaticConversion() public {
  setupInventory();bytes32 h=metadataHash(1);
  vm.prank(ALICE);nft.mintWithToken(1,address(alt),3000,h,ALICE);
  assertEq(alt.balanceOf(CREATOR),2550);assertEq(alt.balanceOf(address(nft.rewardPool())),450);assertEq(key.balanceOf(CREATOR),0);
  assertEq(nft.rewardPool().paidPurchases(),1);assertEq(nft.rewardPool().funds(1,address(alt)),450);
 }
 function testPriceAdminOnlyAndMaximumThreeTokens() public {
  MintTestKey third=new MintTestKey();MintTestKey fourth=new MintTestKey();
  vm.prank(ALICE);vm.expectRevert();nft.configurePayment(KEY,true,100,100,100);
  vm.startPrank(CREATOR);nft.configurePayment(address(alt),true,100,100,100);nft.configurePayment(address(third),true,100,100,100);
  vm.expectRevert(bytes4(keccak256("ErrMaximumThreePaymentTokens()")));nft.configurePayment(address(fourth),true,100,100,100);vm.stopPrank();
 }
 function testPaidRandomClaimRetainsOriginalPriceAndTokenAfterDisable() public {
  setupInventory();vm.prank(ALICE);uint256 id=nft.requestRandomMint{value:FEE}(address(alt),bytes32(0),BOB,1000);
  vm.prank(CREATOR);nft.configurePayment(address(alt),false,5000,6000,7000);
  entropy.fulfill(IslandsRewardLaunchBase(address(nft)),1,0);nft.allocateRandomMint(id);nft.claimRandomMint(id,address(0));
  assertEq(alt.balanceOf(CREATOR),850);assertEq(alt.balanceOf(address(nft.rewardPool())),150);assertEq(nft.escrowed(address(alt)),0);assertEq(nft.ownerOf(1),BOB);
 }
 function testRefundOriginalTokenAfterPriceChange() public {
  setupInventory();uint256 before=alt.balanceOf(ALICE);
  vm.prank(ALICE);nft.requestRandomMint{value:FEE}(address(alt),REGION,BOB,2000);
  vm.prank(CREATOR);nft.configurePayment(address(alt),false,5000,6000,7000);
  vm.warp(4600);nft.expireRandomMint(1);assertEq(nft.randomRefunds(ALICE,address(alt)),2000);
  vm.prank(ALICE);nft.withdrawRandomRefund(address(alt));assertEq(alt.balanceOf(ALICE),before);assertEq(nft.escrowed(address(alt)),0);
 }
 function testStaleQueueActionsCannotProcessAnotherDraw() public {
  setupInventory();
  vm.prank(ALICE);uint256 first=nft.requestRandomMint{value:FEE}(address(alt),bytes32(0),ALICE,1000);
  alt.mint(BOB,10000);vm.deal(BOB,1 ether);
  vm.startPrank(BOB);alt.approve(address(nft),10000);uint256 second=nft.requestRandomMint{value:FEE}(address(alt),REGION,BOB,2000);vm.stopPrank();
  entropy.fulfill(IslandsRewardLaunchBase(address(nft)),1,0);
  nft.allocateRandomMint(first);
  assertEq(nft.nextDraw(),second);
  vm.warp(4600);
  vm.expectRevert();nft.expireRandomMint(first);
  assertEq(nft.nextDraw(),second);assertEq(nft.randomRefunds(BOB,address(alt)),0);
  nft.expireRandomMint(second);assertEq(nft.randomRefunds(BOB,address(alt)),2000);
 }
 function testStaleAllocationCannotProcessReadyNextDraw() public {
  setupInventory();
  vm.prank(ALICE);uint256 first=nft.requestRandomMint{value:FEE}(address(alt),bytes32(0),ALICE,1000);
  alt.mint(BOB,10000);vm.deal(BOB,1 ether);
  vm.startPrank(BOB);alt.approve(address(nft),10000);uint256 second=nft.requestRandomMint{value:FEE}(address(alt),REGION,BOB,2000);vm.stopPrank();
  entropy.fulfill(IslandsRewardLaunchBase(address(nft)),1,0);entropy.fulfill(IslandsRewardLaunchBase(address(nft)),2,0);
  nft.allocateRandomMint(first);
  vm.expectRevert();nft.allocateRandomMint(first);
  assertEq(nft.nextDraw(),second);
  nft.allocateRandomMint(second);
  assertEq(nft.nextDraw(),second+1);
 }
 function testOldDiscountQuoteInvalidatedOnRepricing() public {
  setupInventory();uint256 signer=0xBEEF;vm.prank(CREATOR);nft.setDiscountVerifier(vm.addr(signer));
  IslandsFlexibleLaunchBase.MintQuote memory q=IslandsFlexibleLaunchBase.MintQuote(ALICE,BOB,address(alt),1,3000,50,999,1000,1300,0,nft.verifierVersion(),metadataHash(1));
  (uint8 v,bytes32 r,bytes32 s)=vm.sign(signer,nft.quoteDigest(q));bytes memory sig=abi.encodePacked(r,s,v);
  vm.prank(CREATOR);nft.configurePayment(address(alt),true,1000,2000,4000);
  vm.prank(ALICE);vm.expectRevert(bytes4(keccak256("ErrDiscountVerifierUnavailable()")));nft.mintWithStakingQuote(q,sig,2250);
 }
 function testMixed100PurchasesAndSeparatePrizes() public {
  IslandsFlexibleRewardPool pool=new IslandsFlexibleRewardPool(address(this),CREATOR);
  key.mint(address(pool),7500);alt.mint(address(pool),15000);
  for(uint256 i=1;i<=100;i++){bool odd=i%2==1;pool.recordPurchase(i,odd?KEY:address(alt),odd?1000:2000);}
  assertEq(pool.paidPurchases(),100);assertEq(pool.funds(1,KEY),7500);assertEq(pool.funds(1,address(alt)),15000);
  address[] memory winners=new address[](5);winners[0]=ALICE;winners[1]=BOB;
  vm.roll(1256);vm.prank(CREATOR);pool.finalize(1,winners,bytes32(uint256(1)));
  assertEq(pool.claimable(ALICE,KEY),4500);assertEq(pool.claimable(ALICE,address(alt)),9000);
  assertEq(pool.funds(2,KEY),1125);assertEq(pool.funds(2,address(alt)),2250);
  uint256 before=alt.balanceOf(ALICE);vm.prank(ALICE);pool.claim(address(alt));assertEq(alt.balanceOf(ALICE)-before,9000);assertEq(pool.claimable(ALICE,KEY),4500);
 }
 function testRewardPolicyChangesOnlyNextRoundAndPreservesLiabilities() public {
  IslandsFlexibleRewardPool pool=new IslandsFlexibleRewardPool(address(this),CREATOR);
  uint16[] memory shares=new uint16[](2);shares[0]=7000;shares[1]=3000;
  vm.expectRevert();pool.configureNextRound(1,2500,2,shares);
  vm.prank(CREATOR);pool.configureNextRound(1,2500,2,shares);
  assertEq(pool.contribution(10000),1500);
  key.mint(address(pool),155000);
  for(uint256 i=1;i<=100;i++)pool.recordPurchase(i,KEY,10000);
  assertEq(pool.openRound(),2);assertEq(pool.contribution(10000),2500);
  pool.recordPurchase(101,KEY,10000);pool.recordPurchase(102,KEY,10000);
  assertEq(pool.openRound(),3);assertEq(pool.funds(1,KEY),150000);assertEq(pool.funds(2,KEY),5000);
  vm.roll(1256);address[] memory winners=new address[](5);winners[0]=ALICE;winners[1]=BOB;
  vm.prank(CREATOR);pool.finalize(1,winners,bytes32(uint256(1)));
  assertEq(pool.claimable(ALICE,KEY),90000);assertEq(pool.claimable(BOB,KEY),37500);
  winners=new address[](2);winners[0]=ALICE;winners[1]=BOB;
  vm.prank(CREATOR);pool.finalize(2,winners,bytes32(uint256(2)));
  assertEq(pool.claimable(ALICE,KEY),93500);assertEq(pool.claimable(BOB,KEY),39000);
  assertEq(pool.funds(3,KEY),22500);assertEq(pool.liabilities(KEY),155000);
 }
 function testRewardInvalidPolicyAndZeroContribution() public {
  IslandsFlexibleRewardPool pool=new IslandsFlexibleRewardPool(address(this),CREATOR);
  uint16[] memory shares=new uint16[](1);shares[0]=9999;
  vm.prank(CREATOR);vm.expectRevert();pool.configureNextRound(1,0,1,shares);
  shares[0]=10000;
  vm.prank(CREATOR);vm.expectRevert();pool.configureNextRound(2,0,1,shares);
  vm.prank(CREATOR);pool.configureNextRound(1,0,1,shares);
  key.mint(address(pool),15000);
  for(uint256 i=1;i<=100;i++)pool.recordPurchase(i,KEY,1000);
  assertEq(pool.contribution(1000),0);
  pool.recordPurchase(101,KEY,1000);assertEq(pool.openRound(),3);
  assertEq(pool.funds(2,KEY),0);assertEq(pool.liabilities(KEY),15000);
 }
 function testFeeTokenCannotDebitOrConsumeEdition() public {
  setupInventory();MintFeeKey bad=new MintFeeKey();bad.mint(ALICE,100000);
  vm.prank(CREATOR);nft.configurePayment(address(bad),true,1000,2000,3000);
  vm.prank(ALICE);bad.approve(address(nft),3000);
  bytes32 h=metadataHash(1);
  vm.prank(ALICE);vm.expectRevert();nft.mintWithToken(1,address(bad),3000,h,ALICE);
  assertEq(bad.balanceOf(ALICE),100000);assertEq(bad.balanceOf(CREATOR),0);assertEq(nft.issuedCount(),0);assertEq(nft.availableInPool(bytes32(0)),4);assertEq(nft.rewardPool().paidPurchases(),0);
 }
 function testDisabledTokenCannotStartNewMint() public {
  setupInventory();vm.prank(CREATOR);nft.configurePayment(address(alt),false,1000,2000,3000);
  bytes32 h=metadataHash(1);
  vm.prank(ALICE);vm.expectRevert();nft.mintWithToken(1,address(alt),3000,h,ALICE);
  vm.prank(ALICE);vm.expectRevert();nft.requestRandomMint{value:FEE}(address(alt),REGION,BOB,2000);
  assertEq(nft.issuedCount(),0);assertEq(nft.drawCount(),0);assertEq(alt.balanceOf(ALICE),10000000);
 }
 function testUnauthorizedBatchAndOwnershipStayIntact() public {
  IslandsFlexibleLaunchBase.IslandBatch[] memory a=batch(1,1);
  vm.prank(ALICE);vm.expectRevert();nft.registerIslandBatch(a);
  vm.prank(ALICE);vm.expectRevert();nft.transferOwnership(ALICE);
  assertEq(nft.owner(),CREATOR);assertEq(nft.MINT_PROCEEDS_RECIPIENT(),CREATOR);assertEq(nft.availableInPool(bytes32(0)),0);
 }
 function testFuzzFlexiblePriceBounds(uint128 amount,uint256 stake) public {
  vm.assume(amount>=100);vm.prank(CREATOR);nft.configurePayment(KEY,true,amount,amount,amount);
  uint256 expected=uint256(amount)*(stake>=50?7500:stake>=30?8000:stake>=15?8500:stake>=5?9000:stake>=1?9500:10000)/10000;
  assertEq(nft.priceForStake(KEY,0,stake),expected);assertEq(nft.priceForStake(KEY,1,stake),expected);assertEq(nft.priceForStake(KEY,2,stake),expected);
 }
}
