// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IslandsRewardLaunch} from "../contracts/IslandsRewardLaunch.sol";
import {IslandsRewardLaunchBase} from "../contracts/IslandsRewardLaunchBase.sol";
import {MintTestKey,MintRejectingReceiver,MintFeeKey,MintSenderFeeKey} from "./KeyMintMocks.sol";

// Test-only ERC-1271 verifier: exact digest and signature binding, with invalid
// magic and reverting branches. No private key or production configuration.
contract RewardTest1271Verifier {
    bytes32 immutable digest;
    bytes32 immutable signatureHash;
    uint8 immutable mode;
    constructor(bytes32 d,bytes memory s,uint8 m) { digest=d;signatureHash=keccak256(s);mode=m; }
    function isValidSignature(bytes32 d,bytes calldata s) external view returns(bytes4) {
        if(mode==2) revert("Verifier unavailable");
        if(mode==1 || d!=digest || keccak256(s)!=signatureHash) return 0xffffffff;
        return 0x1626ba7e;
    }
}

contract IslandsRewardDirectTest is Test {
    address constant CREATOR=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
    address constant KEY=address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
    uint256 constant SIGNER_KEY=0xBEEF;
    string constant URI="https://islands-kappa.vercel.app/nft/000001-N.json";
    address alice=address(0xA11CE);
    address bob=address(0xB0B);
    IslandsRewardLaunch nft;
    MintTestKey key;
    function setUp() public {
        vm.chainId(8453);vm.warp(1000);vm.roll(1000);
        MintTestKey template=new MintTestKey();vm.etch(KEY,address(template).code);key=MintTestKey(KEY);
        nft=new IslandsRewardLaunch(CREATOR);key.mint(alice,1000000 ether);
        vm.prank(alice);key.approve(address(nft),750000 ether);
        vm.startPrank(CREATOR);
        nft.registerEdition(1,false,URI,bytes32(uint256(123)));
        nft.setMintOffer(1,URI,750000 ether);
        vm.stopPrank();
    }
    function enable() internal {
        vm.startPrank(CREATOR);nft.setDiscountVerifier(vm.addr(SIGNER_KEY));nft.setKeyMintEnabled(true);vm.stopPrank();
    }
    function quote() internal view returns(IslandsRewardLaunchBase.MintQuote memory) {
        return IslandsRewardLaunchBase.MintQuote(alice,bob,1,750000 ether,50,999,1000,1300,0,nft.verifierVersion(),keccak256(bytes(URI)));
    }
    function sign(IslandsRewardLaunchBase.MintQuote memory q) internal view returns(bytes memory) {
        (uint8 v,bytes32 r,bytes32 s)=vm.sign(SIGNER_KEY,nft.quoteDigest(q));return abi.encodePacked(r,s,v);
    }
    function mint(IslandsRewardLaunchBase.MintQuote memory q,bytes memory sig,uint256 price) internal {
        vm.prank(alice);nft.mintWithStakingQuote(q,sig,price);
    }
    function testLaunchStartsClosedAndVerifierUnset() public view {
        assertFalse(nft.keyMintEnabled());assertEq(nft.discountVerifier(),address(0));
        assertEq(nft.owner(),CREATOR);assertEq(nft.MINT_PROCEEDS_RECIPIENT(),CREATOR);
        (address royaltyRecipient,uint256 royaltyAmount)=nft.royaltyInfo(1,10000);
        assertEq(royaltyRecipient,address(bytes20(hex"69d77152842eff2642af99cde5b8513e7c77b1b3")));assertEq(royaltyAmount,1000);
        assertEq(nft.ROYALTY_RECIPIENT(),royaltyRecipient);
    }
    function testRoyaltyActualCollectionFullWidthBoundaries() public view {
        uint256 max=type(uint256).max;
        uint256[10] memory values=[uint256(0),1,9,10,11,100,max/1000,max/1000+1,max-1,max];
        for(uint256 i;i<values.length;i++){
            (address recipient,uint256 amount)=nft.royaltyInfo(1,values[i]);
            assertEq(recipient,nft.ROYALTY_RECIPIENT());
            assertEq(amount,values[i]/10);
        }
        assertTrue(nft.supportsInterface(0x2a55205a));
    }
    function testFuzzActualCollectionRoyalty(uint256 salePrice,uint256 tokenId) public view {
        (address recipient,uint256 amount)=nft.royaltyInfo(tokenId,salePrice);
        assertEq(recipient,nft.ROYALTY_RECIPIENT());
        assertEq(amount,salePrice/10);
        assertLe(amount*10,salePrice);
        assertLt(salePrice-amount*10,10);
    }
    function testRejectOtherNetwork() public {
        vm.chainId(84532);vm.expectRevert("Base mainnet only");new IslandsRewardLaunch(CREATOR);
    }
    function testStableNorthSouthAllocation() public view {
        assertEq(nft.editionTokenId(1,false),1);assertEq(nft.editionTokenId(1,true),2);
        assertEq(nft.editionTokenId(100,false),199);assertEq(nft.editionTokenId(100,true),200);
        assertEq(nft.editionTokenId(500,true),1000);
    }
    function testCannotRebindEditionOrUseUnregisteredURI() public {
        vm.startPrank(CREATOR);
        vm.expectRevert("Edition already registered");nft.registerEdition(1,false,URI,bytes32(uint256(4)));
        vm.expectRevert("Wrong canonical metadata URI");nft.registerEdition(1,true,URI,bytes32(uint256(4)));
        vm.expectRevert("Unregistered or changed edition");nft.setMintOffer(1,"ipfs://other",750000 ether);
        vm.expectRevert("Unregistered or changed edition");nft.issue(bob,2,URI);
        vm.expectRevert("Direct price must be 750000 KEY");nft.setMintOffer(1,URI,1);
        vm.stopPrank();
    }
    function testOnlyOwnerMayRegisterOrConfigureVerifier() public {
        vm.startPrank(alice);vm.expectRevert();nft.registerEdition(2,false,URI,bytes32(uint256(4)));
        vm.expectRevert();nft.setDiscountVerifier(alice);vm.stopPrank();
    }
    function testDirectFullPriceAndCanonicalMetadata() public {
        enable();vm.prank(alice);nft.mintWithKey(1,750000 ether,keccak256(bytes(URI)),alice);
        assertEq(key.balanceOf(CREATOR),750000 ether*85/100);assertEq(key.balanceOf(address(nft.rewardPool())),750000 ether*15/100);assertEq(nft.rewardPool().paidPurchases(),1);assertEq(nft.issuedCount(),1);assertEq(nft.ownerOf(1),alice);assertEq(nft.tokenURI(1),URI);
    }
    function testGiftCountsAsIssuanceButNotPurchase() public {
        vm.prank(CREATOR);nft.issue(bob,1,URI);
        assertEq(nft.issuedCount(),1);assertEq(nft.rewardPool().paidPurchases(),0);
    }
    function testRewardCodeSizeWithinEvmLimits() public view {
        assertLe(address(nft).code.length,24576);
        assertLe(address(nft.rewardPool()).code.length,24576);
        assertLe(type(IslandsRewardLaunch).creationCode.length+32,49152);
    }
    function testDiscountTiers() public view {
        uint256[12] memory counts=[uint256(0),1,4,5,14,15,29,30,49,50,51,100];
        uint256[12] memory prices=[uint256(750000),712500,712500,675000,675000,637500,637500,600000,600000,562500,562500,562500];
        for(uint256 i;i<counts.length;i++)assertEq(nft.directPriceForStake(counts[i]),prices[i]*1 ether);
    }
    function testEIP712StructMatchesViem() public view {
        IslandsRewardLaunchBase.MintQuote memory q=quote();q.verifierVersion=1;q.metadataHash=bytes32(uint256(0x1212121212121212121212121212121212121212121212121212121212121212));
        assertEq(keccak256(abi.encode(nft.QUOTE_TYPEHASH(),q)),0x470b84afacb328be86f0a5fdf0737b5bb0b622a4901e0f75c5affe03fbe5e3c5);
    }
    function testFuzzCanonicalSlotsDoNotCollide(uint64 island) public view {
        vm.assume(island>0);
        assertEq(nft.editionTokenId(island,true),nft.editionTokenId(island,false)+1);
        assertEq(nft.editionTokenId(uint256(island)+1,false),nft.editionTokenId(island,true)+1);
    }
    function testFuzzMaximumDiscount(uint256 count) public view {
        uint256 price=nft.directPriceForStake(count);assertGe(price,562500 ether);assertLe(price,750000 ether);
    }
    function testSignedDiscountPaysExactlyAndDeliversNFT() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();mint(q,sign(q),562500 ether);
        assertEq(nft.ownerOf(1),bob);assertEq(key.balanceOf(CREATOR),562500 ether*85/100);assertEq(key.balanceOf(address(nft.rewardPool())),562500 ether*15/100);
        assertEq(key.balanceOf(alice),437500 ether);assertEq(nft.quoteNonces(alice),1);
        assertEq(key.allowance(alice,address(nft)),187500 ether);
    }
    function testSelfReportedStakeIsRejected() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);q.stakedKeys=500;
        vm.expectRevert("Invalid staking proof");mint(q,sig,562500 ether);assertEq(key.balanceOf(CREATOR),0);
    }
    function testQuoteBindsRecipientTokenAndPrice() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);
        q.recipient=alice;vm.expectRevert("Invalid staking proof");mint(q,sig,562500 ether);
        q.recipient=bob;q.tokenId=2;vm.expectRevert("Invalid staking proof");mint(q,sig,562500 ether);
        q.tokenId=1;vm.expectRevert("Discount price changed");mint(q,sig,562500 ether-1);
        assertEq(key.balanceOf(CREATOR),0);
    }
    function testReplayAndBuyerCancellation() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);
        vm.prank(alice);nft.invalidateMyQuotes();vm.expectRevert("Quote nonce changed");mint(q,sig,562500 ether);
        q.nonce=1;sig=sign(q);mint(q,sig,562500 ether);
        vm.expectRevert("Quote nonce changed");mint(q,sig,562500 ether);
    }
    function testExpiredFutureAndOversizedValidityRejected() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();q.deadline=999;
        bytes memory sig=sign(q);vm.expectRevert("Expired or invalid quote");mint(q,sig,562500 ether);
        q=quote();q.issuedAt=1001;sig=sign(q);vm.expectRevert("Expired or invalid quote");mint(q,sig,562500 ether);
        q=quote();q.deadline=1601;sig=sign(q);vm.expectRevert("Expired or invalid quote");mint(q,sig,562500 ether);
    }
    function testStaleOrFutureStakeSnapshotRejected() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();q.stakeBlock=699;
        bytes memory sig=sign(q);vm.expectRevert("Invalid stake snapshot");mint(q,sig,562500 ether);
        q.stakeBlock=1001;sig=sign(q);vm.expectRevert("Invalid stake snapshot");mint(q,sig,562500 ether);
    }
    function testVerifierRotationAndDisableInvalidateQuote() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);
        vm.prank(CREATOR);nft.setDiscountVerifier(vm.addr(SIGNER_KEY));
        vm.expectRevert("Discount verifier unavailable");mint(q,sig,562500 ether);
        q=quote();sig=sign(q);vm.prank(CREATOR);nft.setDiscountVerifier(address(0));
        vm.expectRevert("Discount verifier unavailable");mint(q,sig,562500 ether);
    }
    function testQuoteCannotBeUsedOnDifferentContractOrChain() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);
        IslandsRewardLaunchBase other=new IslandsRewardLaunch(CREATOR);assertTrue(other.quoteDigest(q)!=nft.quoteDigest(q));
        vm.chainId(84532);vm.expectRevert("Invalid staking proof");mint(q,sig,562500 ether);
    }
    function testReceiverFailureRollsBackPaymentNonceAndOffer() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();q.recipient=address(new MintRejectingReceiver());
        bytes memory sig=sign(q);vm.expectRevert();mint(q,sig,562500 ether);
        assertEq(key.balanceOf(CREATOR),0);assertEq(nft.rewardPool().paidPurchases(),0);assertEq(nft.issuedCount(),0);assertEq(nft.quoteNonces(alice),0);
        (uint256 price,)=nft.mintOffers(1);assertEq(price,750000 ether);
    }
    function testPauseStopsDiscountPayment() public {
        enable();IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);
        vm.prank(CREATOR);nft.setKeyMintEnabled(false);vm.expectRevert("KEY mint disabled");mint(q,sig,562500 ether);
    }
    // Slither incorrect-equality: compare transaction deltas, not absolute balances.
    function testPreexistingBalancesDoNotBlockExactMint() public {
        enable();
        address pool=address(nft.rewardPool());
        key.mint(CREATOR,17 ether);key.mint(pool,23 ether);
        vm.prank(alice);nft.mintWithKey(1,750000 ether,keccak256(bytes(URI)),alice);
        assertEq(key.balanceOf(CREATOR),17 ether+750000 ether*85/100);
        assertEq(key.balanceOf(pool),23 ether+750000 ether*15/100);
        assertEq(key.balanceOf(alice),250000 ether);
        assertEq(nft.rewardPool().paidPurchases(),1);
        assertEq(nft.rewardPool().liabilities(),750000 ether*15/100);
        assertEq(nft.ownerOf(1),alice);
    }
    function testSenderTaxCannotOverchargeSignedBuyer() public {
        enable();
        MintSenderFeeKey template=new MintSenderFeeKey();vm.etch(KEY,address(template).code);
        IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);
        vm.expectRevert("Unexpected mint debit");mint(q,sig,562500 ether);
        assertEq(key.balanceOf(alice),1000000 ether);
        assertEq(key.allowance(alice,address(nft)),750000 ether);
        assertEq(key.balanceOf(CREATOR),0);
        assertEq(key.balanceOf(address(nft.rewardPool())),0);
        assertEq(nft.rewardPool().paidPurchases(),0);
        assertEq(nft.rewardPool().liabilities(),0);
        assertEq(nft.issuedCount(),0);assertEq(nft.quoteNonces(alice),0);
        (uint256 price,)=nft.mintOffers(1);assertEq(price,750000 ether);
    }
    function testTaxedTokenCannotUnderpayCreator() public {
        enable();MintFeeKey template=new MintFeeKey();vm.etch(KEY,address(template).code);
        IslandsRewardLaunchBase.MintQuote memory q=quote();bytes memory sig=sign(q);
        vm.expectRevert("Incomplete mint payout");mint(q,sig,562500 ether);
        assertEq(nft.quoteNonces(alice),0);assertEq(key.balanceOf(CREATOR),0);
    }

    function testMalformedSignatureDoesNotChargeBuyerOrConsumeOffer() public {
        enable();
        IslandsRewardLaunchBase.MintQuote memory q=quote();
        vm.expectRevert("Invalid staking proof");mint(q,hex"1234",562500 ether);
        assertEq(key.balanceOf(alice),1000000 ether);
        assertEq(nft.quoteNonces(alice),0);assertEq(nft.rewardPool().paidPurchases(),0);
        (uint256 price,)=nft.mintOffers(1);assertEq(price,750000 ether);
    }
    function testERC1271VerifierChecksMagicDigestAndSignature() public {
        enable();
        bytes memory sig=hex"12345678";
        for(uint8 mode=0;mode<3;mode++){
            IslandsRewardLaunchBase.MintQuote memory q=quote();
            q.verifierVersion=nft.verifierVersion()+1;
            RewardTest1271Verifier verifier=new RewardTest1271Verifier(nft.quoteDigest(q),sig,mode);
            vm.prank(CREATOR);nft.setDiscountVerifier(address(verifier));
            if(mode==0){
                vm.expectRevert("Invalid staking proof");mint(q,hex"12345679",562500 ether);
                q.recipient=alice;
                vm.expectRevert("Invalid staking proof");mint(q,sig,562500 ether);
            } else {
                vm.expectRevert("Invalid staking proof");mint(q,sig,562500 ether);
            }
            assertEq(nft.quoteNonces(alice),0);
            assertEq(nft.rewardPool().paidPurchases(),0);
            assertEq(key.balanceOf(alice),1000000 ether);
        }
        IslandsRewardLaunchBase.MintQuote memory valid=quote();
        valid.verifierVersion=nft.verifierVersion()+1;
        RewardTest1271Verifier good=new RewardTest1271Verifier(nft.quoteDigest(valid),sig,0);
        vm.prank(CREATOR);nft.setDiscountVerifier(address(good));
        mint(valid,sig,562500 ether);
        assertEq(nft.ownerOf(1),bob);
        assertEq(nft.rewardPool().paidPurchases(),1);
    }
    function testSecondPaymentLegFailureRollsBackFirstLeg() public {
        enable();
        uint256 price=750000 ether;
        vm.prank(alice);key.approve(address(nft),price*85/100);
        vm.expectRevert();vm.prank(alice);
        nft.mintWithKey(1,price,keccak256(bytes(URI)),alice);
        assertEq(key.balanceOf(alice),1000000 ether);
        assertEq(key.balanceOf(CREATOR),0);
        assertEq(key.balanceOf(address(nft.rewardPool())),0);
        assertEq(key.allowance(alice,address(nft)),price*85/100);
        assertEq(nft.rewardPool().paidPurchases(),0);
        assertEq(nft.rewardPool().liabilities(),0);assertEq(nft.issuedCount(),0);
        (uint256 offer,)=nft.mintOffers(1);assertEq(offer,price);
    }
}
