// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IslandsLaunch,IIslandsVRF} from "../contracts/IslandsLaunch.sol";
import {MintTestKey,MintRejectingReceiver} from "./KeyMintMocks.sol";

contract MockIslandsVRF is IIslandsVRF {
    uint256 public counter;
    function requestRandomWords(RandomWordsRequest calldata req) external returns(uint256) {
        require(req.numWords==1 && req.subId==1,"Invalid request");
        return ++counter;
    }
    function fulfill(IslandsLaunch nft,uint256 id,uint256 word) external {
        uint256[] memory words=new uint256[](1);words[0]=word;
        nft.rawFulfillRandomWords(id,words);
    }
}
contract IslandsRandomMintTest is Test {
    address constant CREATOR=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
    address constant KEY=address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
    address alice=address(0xA11CE);
    address bob=address(0xB0B);
    bytes32 constant EUROPE=keccak256("Europe");
    bytes32 constant ASIA=keccak256("Asia");
    uint256 constant SIGNER=0xBEEF;
    IslandsLaunch nft; MintTestKey key; MockIslandsVRF vrf;
    function setUp() public {
        vm.chainId(8453);vm.warp(1000);vm.roll(1000);
        MintTestKey template=new MintTestKey();vm.etch(KEY,address(template).code);key=MintTestKey(KEY);
        nft=new IslandsLaunch();vrf=new MockIslandsVRF();key.mint(alice,2000000 ether);
        vm.prank(alice);key.approve(address(nft),type(uint256).max);
        vm.startPrank(CREATOR);
        for(uint256 id=1;id<=3;id++){
            string memory uri=nft.editionMetadataURI(id,false);
            nft.registerEdition(id,false,uri,bytes32(id));
            nft.setEditionRegion(2*id-1,id==3?ASIA:EUROPE);
            nft.setMintOffer(2*id-1,uri,750000 ether);
        }
        nft.configureRandomness(address(vrf),bytes32(uint256(1)),1,3,200000,true);
        nft.setDiscountVerifier(vm.addr(SIGNER));
        nft.setKeyMintEnabled(true);nft.setRandomMintEnabled(true);vm.stopPrank();
    }
    function request(bytes32 region,uint256 price) internal returns(uint256){
        vm.prank(alice);return nft.requestRandomMint(region,bob,price);
    }
    function testBlindEscrowAllocationAndPrimaryPayout() public {
        uint256 id=request(bytes32(0),250000 ether);
        assertEq(key.balanceOf(address(nft)),250000 ether);assertEq(key.balanceOf(CREATOR),0);
        vrf.fulfill(nft,1,2);
        assertEq(nft.allocateRandomMint(),5);assertTrue(nft.reservedEdition(5));
        assertEq(nft.availableInPool(ASIA),0);assertEq(nft.availableInPool(bytes32(0)),2);
        nft.claimRandomMint(id,address(0));
        assertEq(nft.ownerOf(5),bob);assertEq(key.balanceOf(CREATOR),250000 ether);
        assertEq(key.balanceOf(address(nft)),0);
        vm.expectRevert();nft.claimRandomMint(id,address(0));
    }
    function testRegionalOnlyAndSharedInventory() public {
        uint256 id=request(EUROPE,500000 ether);
        vrf.fulfill(nft,1,1);assertEq(nft.allocateRandomMint(),3);
        nft.claimRandomMint(id,address(0));assertEq(nft.ownerOf(3),bob);
        assertEq(nft.availableInPool(EUROPE),1);assertEq(nft.availableInPool(ASIA),1);
        vm.prank(alice);nft.mintWithKey(1,750000 ether,keccak256(bytes(nft.editionMetadataURI(1,false))),alice);
        assertEq(nft.availableInPool(EUROPE),0);
        vm.expectRevert();request(EUROPE,500000 ether);
    }
    function testInventoryCannotChangeAfterRequestAndUnauthorizedCallback() public {
        request(bytes32(0),250000 ether);
        vm.expectRevert();request(EUROPE,500000 ether);
        vm.prank(CREATOR);vm.expectRevert();nft.cancelMintOffer(1);
        vm.prank(CREATOR);vm.expectRevert();nft.issue(bob,1,nft.editionMetadataURI(1,false));
        vm.prank(alice);vm.expectRevert();nft.mintWithKey(1,750000 ether,keccak256(bytes(nft.editionMetadataURI(1,false))),alice);
        uint256[] memory words=new uint256[](1);
        vm.expectRevert();nft.rawFulfillRandomWords(1,words);
        vrf.fulfill(nft,999,1);vm.expectRevert();nft.allocateRandomMint();
        vrf.fulfill(nft,1,0);vrf.fulfill(nft,1,2);assertEq(nft.allocateRandomMint(),1);
    }
    function testDiscountQuoteBoundToRegionAndNonce() public {
        IslandsLaunch.RandomMintQuote memory q=IslandsLaunch.RandomMintQuote(alice,bob,EUROPE,500000 ether,50,999,1000,1300,0,nft.verifierVersion());
        (uint8 v,bytes32 r,bytes32 s)=vm.sign(SIGNER,nft.randomQuoteDigest(q));bytes memory sig=abi.encodePacked(r,s,v);
        q.region=ASIA;vm.prank(alice);vm.expectRevert();nft.requestRandomMintWithQuote(q,sig,375000 ether);
        q.region=EUROPE;vm.prank(alice);uint256 id=nft.requestRandomMintWithQuote(q,sig,375000 ether);
        vrf.fulfill(nft,1,0);nft.allocateRandomMint();nft.claimRandomMint(id,address(0));
        assertEq(key.balanceOf(CREATOR),375000 ether);
        vm.prank(alice);vm.expectRevert();nft.requestRandomMintWithQuote(q,sig,375000 ether);
    }
    function testRejectingRecipientDoesNotLockOtherDraws() public {
        address reject=address(new MintRejectingReceiver());
        vm.prank(alice);uint256 id=nft.requestRandomMint(bytes32(0),reject,250000 ether);
        vrf.fulfill(nft,1,0);nft.allocateRandomMint();
        vm.expectRevert();nft.claimRandomMint(id,address(0));
        vm.expectRevert();nft.claimRandomMint(id,bob);
        vm.prank(alice);nft.claimRandomMint(id,bob);
        assertEq(nft.ownerOf(1),bob);
        request(EUROPE,500000 ether);
    }
    function testAllTiers() public view {
        uint256[6] memory count=[uint256(0),1,5,15,30,50];
        uint256[6] memory blind=[uint256(250000),237500,225000,212500,200000,187500];
        uint256[6] memory regional=[uint256(500000),475000,450000,425000,400000,375000];
        for(uint256 i;i<6;i++){assertEq(nft.randomPriceForStake(bytes32(0),count[i]),blind[i]*1 ether);assertEq(nft.randomPriceForStake(EUROPE,count[i]),regional[i]*1 ether);}
    }
}
