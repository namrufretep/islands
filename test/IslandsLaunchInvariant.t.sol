// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {IslandsLaunch} from "../contracts/IslandsLaunch.sol";
import {MintTestKey} from "./KeyMintMocks.sol";
import {MockIslandsEntropy} from "./IslandsRandomMint.t.sol";

/// Stateful model: only two funded users, no donations or external NFT transfers.
contract LaunchHandler is Test {
    IslandsLaunch internal immutable nft;
    MockIslandsEntropy internal immutable entropy;
    address internal constant ALICE = address(0xA11CE);
    address internal constant BOB = address(0xB0B);
    bytes32 internal constant EUROPE = keccak256("Europe");
    bytes32 internal constant ASIA = keccak256("Asia");
    uint256 public paid;
    uint256 public delivered;
    constructor(IslandsLaunch collection, MockIslandsEntropy oracle) {
        nft = collection; entropy = oracle;
    }
    function actor(uint256 seed) internal pure returns (address) {
        return seed % 2 == 0 ? ALICE : BOB;
    }
    function request(uint256 who, uint256 where) external {
        address user = actor(who);
        bytes32 region = where % 3 == 0 ? bytes32(0) : where % 3 == 1 ? EUROPE : ASIA;
        uint256 price = nft.randomPriceForStake(region,0);
        vm.prank(user);
        try nft.requestRandomMint{value: 0.000005 ether}(region,user,price) returns (uint256) {} catch {}
    }
    function fulfill(uint256 seed, uint256 word) external {
        uint256 count = nft.drawCount();
        if(count == 0) return;
        IslandsLaunch.Draw memory d = nft.getDraw(1 + seed % count);
        if(d.id != 0) entropy.fulfill(nft,d.sequence,word);
    }
    function allocate() external {
        try nft.allocateRandomMint() returns (uint256) {} catch {}
    }
    function expire() external {
        try nft.expireRandomMint() {} catch {}
    }
    function advanceTime(uint256 delta) external {
        vm.warp(block.timestamp + delta % 7201);
    }
    function claim(uint256 seed) external {
        uint256 count = nft.drawCount();
        if(count == 0) return;
        uint256 id = 1 + seed % count;
        (, , , uint256 price) = nft.randomClaims(id);
        try nft.claimRandomMint(id,address(0)) {
            paid += price; delivered++;
        } catch {}
    }
    function refund(uint256 who) external {
        vm.prank(actor(who));
        try nft.withdrawRandomRefund() {} catch {}
    }
    function direct(uint256 who, uint256 seed) external {
        address user = actor(who);
        uint256 island = 1 + seed % 4;
        string memory uri = nft.editionMetadataURI(island,false);
        vm.prank(user);
        try nft.mintWithKey(2*island-1,750000 ether,keccak256(bytes(uri)),user) {
            paid += 750000 ether; delivered++;
        } catch {}
    }
}

contract IslandsLaunchInvariantTest is StdInvariant, Test {
    address internal constant CREATOR = address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
    address internal constant KEY = address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07"));
    address internal constant ALICE = address(0xA11CE);
    address internal constant BOB = address(0xB0B);
    bytes32 internal constant EUROPE = keccak256("Europe");
    bytes32 internal constant ASIA = keccak256("Asia");
    uint256 internal constant INITIAL = 10000000 ether;
    IslandsLaunch internal nft;
    MintTestKey internal key;
    LaunchHandler internal handler;

    function setUp() public {
        vm.chainId(8453); vm.warp(1000); vm.roll(1000);
        MintTestKey template = new MintTestKey();
        vm.etch(KEY,address(template).code); key = MintTestKey(KEY);
        nft = new IslandsLaunch();
        MockIslandsEntropy entropy = new MockIslandsEntropy();
        key.mint(ALICE,INITIAL); key.mint(BOB,INITIAL);
        vm.deal(ALICE,1 ether); vm.deal(BOB,1 ether);
        vm.prank(ALICE); key.approve(address(nft),type(uint256).max);
        vm.prank(BOB); key.approve(address(nft),type(uint256).max);
        vm.startPrank(CREATOR);
        for(uint256 island=1; island<=4; island++) {
            uint256 token = 2*island-1;
            string memory uri = nft.editionMetadataURI(island,false);
            nft.registerEdition(island,false,uri,bytes32(island));
            nft.setEditionRegion(token,island<=2 ? EUROPE : ASIA);
            if(island!=4) nft.setRandomEligibility(token,true);
            nft.setMintOffer(token,uri,750000 ether);
        }
        nft.configureRandomness(address(entropy),entropy.PROVIDER(),500000);
        nft.setKeyMintEnabled(true); nft.setRandomMintEnabled(true);
        vm.stopPrank();
        handler = new LaunchHandler(nft,entropy);
        bytes4[] memory selectors = new bytes4[](8);
        selectors[0]=handler.request.selector;
        selectors[1]=handler.fulfill.selector;
        selectors[2]=handler.allocate.selector;
        selectors[3]=handler.expire.selector;
        selectors[4]=handler.advanceTime.selector;
        selectors[5]=handler.claim.selector;
        selectors[6]=handler.refund.selector;
        selectors[7]=handler.direct.selector;
        targetContract(address(handler));
        targetSelector(FuzzSelector({addr:address(handler),selectors:selectors}));
    }

    /// forge-config: default.invariant.runs = 256
    /// forge-config: default.invariant.depth = 64
    function invariantEscrowMatchesOutstandingLiabilities() public view {
        uint256 liability = nft.randomRefunds(ALICE) + nft.randomRefunds(BOB);
        uint256 pending;
        uint256 count = nft.drawCount();
        for(uint256 i=1;i<=count;i++) {
            IslandsLaunch.Draw memory d = nft.getDraw(i);
            (uint256 token,,,uint256 price) = nft.randomClaims(i);
            if(d.id!=0) { liability += d.price; pending++; assertEq(token,0); }
            if(token!=0) { liability += price; assertTrue(nft.reservedEdition(token)); }
        }
        assertEq(pending,nft.pendingDraws());
        assertEq(nft.escrowedKey(),liability);
        assertEq(key.balanceOf(address(nft)),liability);
        assertEq(key.balanceOf(CREATOR),handler.paid());
        assertEq(key.balanceOf(ALICE)+key.balanceOf(BOB)+liability+handler.paid(),2*INITIAL);
    }

    /// forge-config: default.invariant.runs = 256
    /// forge-config: default.invariant.depth = 64
    function invariantPoolMembershipAndDelivery() public view {
        uint256 globalSize=nft.availableInPool(bytes32(0));
        uint256 european=nft.availableInPool(EUROPE);
        uint256 asian=nft.availableInPool(ASIA);
        assertEq(globalSize,european+asian);
        uint256 minted;
        for(uint256 i=1;i<=4;i++) {
            uint256 token=2*i-1;
            uint256 seenGlobal;
            uint256 seenRegion;
            bytes32 region=nft.editionRegion(token);
            for(uint256 j=0;j<globalSize;j++) if(nft.poolTokenAt(bytes32(0),j)==token) seenGlobal++;
            for(uint256 j=0;j<nft.availableInPool(region);j++) if(nft.poolTokenAt(region,j)==token) seenRegion++;
            (uint256 price,)=nft.mintOffers(token);
            bool expected=nft.randomEligible(token) && price!=0 && !nft.reservedEdition(token);
            assertEq(seenGlobal,expected?1:0);
            assertEq(seenRegion,seenGlobal);
            try nft.ownerOf(token) returns(address owner) {
                assertTrue(owner==ALICE || owner==BOB);
                assertEq(price,0); assertFalse(nft.reservedEdition(token));
                assertEq(seenGlobal,0); minted++;
            } catch {}
        }
        assertEq(minted,handler.delivered());
        assertEq(minted,nft.balanceOf(ALICE)+nft.balanceOf(BOB));
    }
}
