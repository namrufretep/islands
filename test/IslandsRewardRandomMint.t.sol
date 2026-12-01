// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IslandsRewardLaunch} from "../contracts/IslandsRewardLaunch.sol";
import {IslandsRewardLaunchBase,IIslandsEntropy as IIslandsRewardEntropy} from "../contracts/IslandsRewardLaunchBase.sol";
import {MintTestKey,MintRejectingReceiver} from "./KeyMintMocks.sol";

contract MockRewardEntropy is IIslandsRewardEntropy {
    uint64 public counter;
    mapping(uint64=>Request) private requests;
    uint128 public constant FEE=0.000005 ether;
    address public constant PROVIDER=address(0x1234);
    function getFeeV2(address provider,uint32) external pure returns(uint128) {
        require(provider==PROVIDER,"Invalid provider");return FEE;
    }
    function requestV2(address provider,uint32) external payable returns(uint64) {
        require(provider==PROVIDER && msg.value==FEE,"Invalid request");
        uint64 seq=++counter;requests[seq]=Request(provider,seq,1,bytes32(0),uint64(block.number),msg.sender,false,1,50);return seq;
    }
    function fulfill(IslandsRewardLaunchBase nft,uint64 id,uint256 word) external {
        nft._entropyCallback(id,PROVIDER,bytes32(word));
        if(requests[id].requester!=address(0)) requests[id].callbackStatus=0;
    }
    function getRequestV2(address,uint64 seq) external view returns(Request memory) {return requests[seq];}
    function markFailed(uint64 seq) external {requests[seq].callbackStatus=3;}
    function revealWithCallback(address provider,uint64 seq,bytes32,bytes32 providerContribution) external {
        Request storage r=requests[seq];require(provider==PROVIDER && (r.callbackStatus==1 || r.callbackStatus==3),"Not recoverable");
        IslandsRewardLaunchBase(r.requester)._entropyCallback(seq,provider,providerContribution);r.callbackStatus=0;
    }
}
contract IslandsRewardRandomMintTest is Test {
    address constant CREATOR=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
    address constant KEY=address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
    address alice=address(0xA11CE);
    address bob=address(0xB0B);
    address carol=address(0xCA901);
    string constant URI="https://islands-kappa.vercel.app/nft/000001-N.json";
    bytes32 constant EUROPE=keccak256("Europe");
    bytes32 constant ASIA=keccak256("Asia");
    uint256 constant SIGNER=0xBEEF;
    uint256 constant FEE=0.000005 ether;
    address constant PROVIDER=address(0x1234);
    IslandsRewardLaunch nft; MintTestKey key; MockRewardEntropy entropy;
    function setUp() public {
        vm.chainId(8453);vm.warp(1000);vm.roll(1000);
        MintTestKey template=new MintTestKey();vm.etch(KEY,address(template).code);key=MintTestKey(KEY);
        nft=new IslandsRewardLaunch(address(0xC1));entropy=new MockRewardEntropy();key.mint(alice,2000000 ether);vm.deal(alice,1 ether);
        vm.prank(alice);key.approve(address(nft),type(uint256).max);
        key.mint(carol,2000000 ether);vm.deal(carol,1 ether);
        vm.prank(carol);key.approve(address(nft),type(uint256).max);
        vm.startPrank(CREATOR);
        for(uint256 id=1;id<=3;id++){
            string memory uri=nft.editionMetadataURI(id,false);
            nft.registerEdition(id,false,uri,bytes32(id));
            nft.setEditionRegion(2*id-1,id==3?ASIA:EUROPE);
            nft.setRandomEligibility(2*id-1,true);
            nft.setMintOffer(2*id-1,uri,750000 ether);
        }
        nft.configureRandomness(address(entropy),PROVIDER,500000);
        nft.setDiscountVerifier(vm.addr(SIGNER));
        nft.setKeyMintEnabled(true);nft.setRandomMintEnabled(true);vm.stopPrank();
    }
    function request(bytes32 region,uint256 price) internal returns(uint256){
        vm.prank(alice);return nft.requestRandomMint{value:FEE}(region,bob,price);
    }
    function testBlindEscrowAllocationAndPrimaryPayout() public {
        uint256 id=request(bytes32(0),250000 ether);
        assertEq(key.balanceOf(address(nft)),250000 ether);assertEq(nft.rewardPool().paidPurchases(),0);assertEq(key.balanceOf(CREATOR),0);
        entropy.fulfill(nft,1,2);
        assertEq(nft.allocateRandomMint(),5);assertTrue(nft.reservedEdition(5));
        assertEq(nft.availableInPool(ASIA),0);assertEq(nft.availableInPool(bytes32(0)),2);
        nft.claimRandomMint(id,address(0));
        assertEq(nft.ownerOf(5),bob);assertEq(nft.rewardPool().paidPurchases(),1);assertEq(key.balanceOf(CREATOR),250000 ether*85/100);assertEq(key.balanceOf(address(nft.rewardPool())),250000 ether*15/100);
        assertEq(key.balanceOf(address(nft)),0);
        vm.expectRevert();nft.claimRandomMint(id,address(0));
    }
    function testRegionalOnlyAndSharedInventory() public {
        uint256 id=request(EUROPE,500000 ether);
        entropy.fulfill(nft,1,1);assertEq(nft.allocateRandomMint(),3);
        nft.claimRandomMint(id,address(0));assertEq(nft.ownerOf(3),bob);
        assertEq(nft.availableInPool(EUROPE),1);assertEq(nft.availableInPool(ASIA),1);
        vm.prank(alice);nft.mintWithKey(1,750000 ether,keccak256(bytes(URI)),alice);
        assertEq(nft.availableInPool(EUROPE),0);
        vm.expectRevert();request(EUROPE,500000 ether);
    }
    function testInventoryCannotChangeAfterRequestAndUnauthorizedCallback() public {
        request(bytes32(0),250000 ether);
        vm.expectRevert();request(EUROPE,500000 ether);
        vm.prank(CREATOR);vm.expectRevert();nft.cancelMintOffer(1);
        vm.prank(CREATOR);vm.expectRevert();nft.issue(bob,1,URI);
        vm.prank(alice);vm.expectRevert();nft.mintWithKey(1,750000 ether,keccak256(bytes(URI)),alice);
        vm.expectRevert();nft._entropyCallback(1,PROVIDER,bytes32(uint256(1)));
        entropy.fulfill(nft,999,1);vm.expectRevert();nft.allocateRandomMint();
        entropy.fulfill(nft,1,0);entropy.fulfill(nft,1,2);assertEq(nft.allocateRandomMint(),1);
    }
    function testDiscountQuoteBoundToRegionAndNonce() public {
        IslandsRewardLaunchBase.RandomMintQuote memory q=IslandsRewardLaunchBase.RandomMintQuote(alice,bob,EUROPE,500000 ether,50,999,1000,1300,0,nft.verifierVersion());
        (uint8 v,bytes32 r,bytes32 s)=vm.sign(SIGNER,nft.randomQuoteDigest(q));bytes memory sig=abi.encodePacked(r,s,v);
        q.region=ASIA;vm.prank(alice);vm.expectRevert();nft.requestRandomMintWithQuote{value:FEE}(q,sig,375000 ether);
        q.region=EUROPE;vm.prank(alice);uint256 id=nft.requestRandomMintWithQuote{value:FEE}(q,sig,375000 ether);
        entropy.fulfill(nft,1,0);nft.allocateRandomMint();nft.claimRandomMint(id,address(0));
        assertEq(key.balanceOf(CREATOR),375000 ether*85/100);assertEq(key.balanceOf(address(nft.rewardPool())),375000 ether*15/100);
        vm.prank(alice);vm.expectRevert();nft.requestRandomMintWithQuote{value:FEE}(q,sig,375000 ether);
    }
    function testRejectingRecipientDoesNotLockOtherDraws() public {
        address reject=address(new MintRejectingReceiver());
        vm.prank(alice);uint256 id=nft.requestRandomMint{value:FEE}(bytes32(0),reject,250000 ether);
        entropy.fulfill(nft,1,0);nft.allocateRandomMint();
        vm.expectRevert();nft.claimRandomMint(id,address(0));
        vm.expectRevert();nft.claimRandomMint(id,bob);
        vm.prank(alice);nft.claimRandomMint(id,bob);
        assertEq(nft.ownerOf(1),bob);
        request(EUROPE,500000 ether);
    }
    function testNewEditionsJoinBothPoolsWithoutReintroducingMintedSlot() public {
        uint256 id=request(bytes32(0),250000 ether);
        entropy.fulfill(nft,1,0);nft.allocateRandomMint();nft.claimRandomMint(id,address(0));
        vm.startPrank(CREATOR);
        string memory uri=nft.editionMetadataURI(10000,true);
        nft.registerEdition(10000,true,uri,bytes32(uint256(1234)));
        nft.setEditionRegion(20000,EUROPE);
        nft.setRandomEligibility(20000,true);
        nft.setMintOffer(20000,uri,750000 ether);
        vm.expectRevert("Already minted");nft.setMintOffer(1,URI,750000 ether);
        vm.stopPrank();
        assertEq(nft.availableInPool(bytes32(0)),3);assertEq(nft.availableInPool(EUROPE),2);
        for(uint256 i;i<3;i++)assertNotEq(nft.poolTokenAt(bytes32(0),i),1);
    }
    function testFeeMismatchDoesNotCollectKeyOrStartDraw() public {
        vm.prank(alice);vm.expectRevert(IslandsRewardLaunchBase.IncorrectEntropyFee.selector);
        nft.requestRandomMint{value:FEE-1}(bytes32(0),bob,250000 ether);
        assertEq(nft.drawCount(),0);assertEq(key.balanceOf(address(nft)),0);
    }
    function testConcurrentCallbacksAreAllocatedInRequestOrder() public {
        uint256 first=request(bytes32(0),250000 ether);
        vm.prank(carol);uint256 second=nft.requestRandomMint{value:FEE}(EUROPE,bob,500000 ether);
        assertEq(nft.pendingDraws(),2);assertEq(nft.escrowedKey(),750000 ether);
        entropy.fulfill(nft,2,1);
        vm.expectRevert();nft.allocateRandomMint();
        entropy.fulfill(nft,1,2);
        assertEq(nft.allocateRandomMint(),5);assertEq(nft.allocateRandomMint(),3);
        nft.claimRandomMint(second,address(0));nft.claimRandomMint(first,address(0));
        assertEq(nft.ownerOf(5),bob);assertEq(nft.ownerOf(3),bob);
        assertEq(nft.pendingDraws(),0);assertEq(nft.escrowedKey(),0);
        assertEq(key.balanceOf(CREATOR),750000 ether*85/100);assertEq(key.balanceOf(address(nft.rewardPool())),750000 ether*15/100);
    }
    function testTimeoutRefundUnblocksReadyNextDrawAndCannotDoubleRefund() public {
        request(bytes32(0),250000 ether);
        vm.prank(carol);uint256 second=nft.requestRandomMint{value:FEE}(EUROPE,bob,500000 ether);
        entropy.fulfill(nft,2,1);
        vm.expectRevert();nft.expireRandomMint();
        vm.warp(4600);
        // Expire only while Pyth reports the request as not started; late callback after expiry is ignored.
        nft.expireRandomMint();
        entropy.fulfill(nft,1,2);
        assertEq(nft.randomRefunds(alice),250000 ether);assertEq(nft.escrowedKey(),750000 ether);
        vm.expectRevert();nft.expireRandomMint();
        assertEq(nft.allocateRandomMint(),3);
        nft.claimRandomMint(second,address(0));
        vm.prank(alice);nft.withdrawRandomRefund();
        assertEq(key.balanceOf(alice),2000000 ether);assertEq(key.balanceOf(CREATOR),500000 ether*85/100);assertEq(key.balanceOf(address(nft.rewardPool())),500000 ether*15/100);
        assertEq(nft.escrowedKey(),0);assertEq(key.balanceOf(address(nft)),0);
        vm.prank(alice);vm.expectRevert();nft.withdrawRandomRefund();
    }
    function testRegionalOutageDoesNotLockUnrelatedDirectMint() public {
        request(EUROPE,500000 ether);
        string memory uri=nft.editionMetadataURI(3,false);
        bytes32 hash=keccak256(bytes(uri));
        vm.prank(carol);nft.mintWithKey(5,750000 ether,hash,carol);
        assertEq(nft.ownerOf(5),carol);
        entropy.fulfill(nft,1,1);
        assertEq(nft.allocateRandomMint(),3);
    }
    function testAdmissionWindowAndConservativeCapacity() public {
        request(EUROPE,500000 ether);
        vm.prank(carol);vm.expectRevert();nft.requestRandomMint{value:FEE}(ASIA,bob,500000 ether);
        vm.warp(1060);
        vm.prank(carol);vm.expectRevert();nft.requestRandomMint{value:FEE}(bytes32(0),bob,250000 ether);
        entropy.fulfill(nft,1,0);nft.allocateRandomMint();
        vm.prank(carol);nft.requestRandomMint{value:FEE}(ASIA,bob,500000 ether);
    }
    function testDirectOnlyInventoryStaysAvailableDuringGlobalDraw() public {
        vm.startPrank(CREATOR);
        string memory uri=nft.editionMetadataURI(4,false);
        nft.registerEdition(4,false,uri,bytes32(uint256(4)));
        nft.setEditionRegion(7,EUROPE);nft.setMintOffer(7,uri,750000 ether);
        vm.stopPrank();
        request(bytes32(0),250000 ether);
        assertEq(nft.availableInPool(bytes32(0)),3);
        bytes32 hash=keccak256(bytes(uri));
        vm.prank(carol);nft.mintWithKey(7,750000 ether,hash,carol);
        assertEq(nft.ownerOf(7),carol);
        vm.prank(CREATOR);vm.expectRevert();nft.setRandomEligibility(5,false);
        entropy.fulfill(nft,1,2);assertEq(nft.allocateRandomMint(),5);
    }
    function testRevealedFailedCallbackCannotBeRefundedAndCanRecoverLate() public {
        uint256 id=request(bytes32(0),250000 ether);
        entropy.markFailed(1);vm.warp(4600);
        vm.expectRevert(IslandsRewardLaunchBase.RandomRecoveryRequired.selector);nft.expireRandomMint();
        nft.recoverRandomMint(id,bytes32(0),bytes32(uint256(1)));
        assertEq(nft.allocateRandomMint(),3);
        nft.claimRandomMint(id,address(0));
        assertEq(nft.ownerOf(3),bob);assertEq(nft.randomRefunds(alice),0);
    }
    function testUnexpiredOrRecoveredDrawCannotRefund() public {
        uint256 id=request(bytes32(0),250000 ether);
        vm.warp(4600);entropy.fulfill(nft,1,0);
        vm.expectRevert();nft.expireRandomMint();
        nft.allocateRandomMint();nft.claimRandomMint(id,address(0));
        assertEq(nft.ownerOf(1),bob);
    }
    function testPausePreservesEscrowAndReadyClaims() public {
        uint256 id=request(bytes32(0),250000 ether);
        vm.startPrank(CREATOR);
        nft.setKeyMintEnabled(false);nft.setRandomMintEnabled(false);
        vm.expectRevert(IslandsRewardLaunchBase.InventoryLocked.selector);
        nft.configureRandomness(address(entropy),PROVIDER,500000);
        vm.stopPrank();
        vm.prank(carol);vm.expectRevert();nft.requestRandomMint{value:FEE}(EUROPE,bob,500000 ether);
        entropy.fulfill(nft,1,1);
        assertEq(nft.allocateRandomMint(),3);
        assertEq(key.balanceOf(address(nft)),nft.escrowedKey());
        nft.claimRandomMint(id,address(0));
        assertEq(nft.ownerOf(3),bob);
        assertEq(nft.escrowedKey(),0);
    }
    function testPausePreservesTimeoutRefundAndPreventsOwnerWithdrawal() public {
        request(bytes32(0),250000 ether);
        vm.startPrank(CREATOR);
        nft.setKeyMintEnabled(false);nft.setRandomMintEnabled(false);
        vm.expectRevert(IslandsRewardLaunchBase.InvalidRandomClaim.selector);nft.withdrawRandomRefund();
        vm.stopPrank();
        vm.warp(4600);nft.expireRandomMint();
        vm.prank(CREATOR);vm.expectRevert(IslandsRewardLaunchBase.InvalidRandomClaim.selector);nft.withdrawRandomRefund();
        assertEq(key.balanceOf(address(nft)),250000 ether);
        vm.prank(alice);nft.withdrawRandomRefund();
        assertEq(key.balanceOf(alice),2000000 ether);
        assertEq(nft.escrowedKey(),0);
    }
    function testFuzzTwoDrawsPreserveUniqueSlotsAndEscrow(uint256 wordA,uint256 wordB,bool reverseClaim) public {
        uint256 first=request(bytes32(0),250000 ether);
        vm.prank(carol);uint256 second=nft.requestRandomMint{value:FEE}(bytes32(0),carol,250000 ether);
        entropy.fulfill(nft,2,wordB);entropy.fulfill(nft,1,wordA);
        uint256 a=nft.allocateRandomMint();uint256 b=nft.allocateRandomMint();
        assertNotEq(a,b);assertEq(nft.availableInPool(bytes32(0)),1);
        assertTrue(nft.reservedEdition(a));assertTrue(nft.reservedEdition(b));
        assertEq(nft.escrowedKey(),500000 ether);assertEq(key.balanceOf(address(nft)),500000 ether);
        if(reverseClaim){nft.claimRandomMint(second,address(0));nft.claimRandomMint(first,address(0));}
        else {nft.claimRandomMint(first,address(0));nft.claimRandomMint(second,address(0));}
        assertEq(nft.ownerOf(a),bob);assertEq(nft.ownerOf(b),carol);
        assertFalse(nft.reservedEdition(a));assertFalse(nft.reservedEdition(b));
        assertEq(nft.escrowedKey(),0);assertEq(key.balanceOf(address(nft)),0);
        assertEq(key.balanceOf(CREATOR),500000 ether*85/100);assertEq(key.balanceOf(address(nft.rewardPool())),500000 ether*15/100);
    }
    function testAllTiers() public view {
        uint256[6] memory count=[uint256(0),1,5,15,30,50];
        uint256[6] memory blind=[uint256(250000),237500,225000,212500,200000,187500];
        uint256[6] memory regional=[uint256(500000),475000,450000,425000,400000,375000];
        for(uint256 i;i<6;i++){assertEq(nft.randomPriceForStake(bytes32(0),count[i]),blind[i]*1 ether);assertEq(nft.randomPriceForStake(EUROPE,count[i]),regional[i]*1 ether);}
    }
}
