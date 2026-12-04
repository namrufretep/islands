// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IslandsRewardLaunch} from "../contracts/IslandsRewardLaunch.sol";
import {IslandsRewardPool} from "../contracts/IslandsRewardPool.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IslandsRewardLaunchBase,IIslandsEntropy} from "../contracts/IslandsRewardLaunchBase.sol";

/// @notice Executes the actual deployed KEY transfer code on a LOCAL Base fork only.
contract IslandsRewardLaunchForkTest is Test {
    function testRealKEYPaymentOnLocalBaseFork() public {
        string memory url=vm.envOr("ISLANDS_BASE_FORK_URL",string(""));
        if(bytes(url).length==0){vm.skip(true);return;}
        vm.createSelectFork(url, 66037533);
        assertEq(block.chainid,8453);
        address creator=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
        IERC20 key=IERC20(address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07")));
        address buyer=address(0xABCD1234);
        IslandsRewardLaunch nft=new IslandsRewardLaunch(creator);
        string memory uri="https://islands-kappa.vercel.app/nft/000001-N.json";
        vm.startPrank(creator);
        nft.registerEdition(1,false,uri,bytes32(uint256(123)));
        nft.setMintOffer(1,uri,750000 ether);nft.setKeyMintEnabled(true);
        vm.stopPrank();
        uint256 beforeBalance=key.balanceOf(creator);
        deal(address(key),buyer,1000000 ether);
        vm.startPrank(buyer);
        key.approve(address(nft),750000 ether);
        nft.mintWithKey(1,750000 ether,keccak256(bytes(uri)),buyer);
        vm.stopPrank();
        assertEq(key.balanceOf(creator)-beforeBalance,637500 ether);
        assertEq(key.balanceOf(address(nft.rewardPool())),112500 ether);
        assertEq(nft.rewardPool().paidPurchases(),1);
        assertEq(nft.rewardPool().liabilities(),112500 ether);
        assertEq(key.balanceOf(buyer),250000 ether);
        assertEq(nft.ownerOf(1),buyer);
        assertEq(nft.tokenURI(1),uri);
    }
    function testRealPythRequestAndStatusOnLocalBaseFork() public {
        string memory url=vm.envOr("ISLANDS_BASE_FORK_URL",string(""));
        if(bytes(url).length==0){vm.skip(true);return;}
        vm.createSelectFork(url, 66037533);
        address source=address(bytes20(hex"6e7d74fa7d5c90fef9f0512987605a6d546181bb"));
        address provider=address(bytes20(hex"52deaa1c84233f7bb8c8a45baede41091c616506"));
        address creator=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
        address buyer=address(0xABCD1234);
        IERC20 key=IERC20(address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07")));
        assertGt(source.code.length,0);
        IslandsRewardLaunch nft=new IslandsRewardLaunch(creator);
        string memory uri="https://islands-kappa.vercel.app/nft/000001-N.json";
        vm.startPrank(creator);
        nft.registerEdition(1,false,uri,bytes32(uint256(123)));
        nft.setEditionRegion(1,keccak256("Europe"));nft.setRandomEligibility(1,true);
        nft.setMintOffer(1,uri,750000 ether);
        nft.configureRandomness(source,provider,500000);
        nft.setKeyMintEnabled(true);nft.setRandomMintEnabled(true);
        vm.stopPrank();
        uint256 fee=nft.entropyFee();assertGt(fee,0);
        deal(address(key),buyer,1000000 ether);vm.deal(buyer,1 ether);
        vm.startPrank(buyer);
        key.approve(address(nft),250000 ether);
        uint256 id=nft.requestRandomMint{value:fee}(bytes32(0),buyer,250000 ether);
        vm.stopPrank();
        assertEq(nft.entropyRequestStatus(id),1);
        assertEq(nft.escrowedKey(),250000 ether);
        assertEq(nft.rewardPool().paidPurchases(),0);
        IslandsRewardLaunchBase.Draw memory d=nft.getDraw(id);
        IIslandsEntropy.Request memory req=IIslandsEntropy(source).getRequestV2(provider,d.sequence);
        assertEq(req.requester,address(nft));assertEq(req.sequenceNumber,d.sequence);
        vm.warp(block.timestamp+1 hours);nft.expireRandomMint();
        vm.prank(buyer);nft.withdrawRandomRefund();
        assertEq(key.balanceOf(buyer),1000000 ether);
        assertEq(nft.rewardPool().liabilities(),0);
    }
    /// Local fork with actual KEY runtime; synthetic balances and NFT metadata for testing only.
    function testRealKEYCompleteRewardRoundOnLocalBaseFork() public {
        string memory url=vm.envOr("ISLANDS_BASE_FORK_URL",string(""));
        if(bytes(url).length==0){vm.skip(true);return;}
        vm.createSelectFork(url, 66037533);
        assertEq(block.chainid,8453);
        address creator=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
        IERC20 key=IERC20(address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07")));
        IslandsRewardLaunch nft=new IslandsRewardLaunch(creator);
        IslandsRewardPool pool=nft.rewardPool();
        address[5] memory ranked=[address(0xa1001),address(0xa1002),address(0xa1003),address(0xa1004),address(0xa1005)];
        uint256[5] memory counts=[uint256(30),25,20,15,10];
        uint256 price=750000 ether;
        uint256 startingCreator=key.balanceOf(creator);
        vm.startPrank(creator);
        for(uint256 island=1;island<=50;island++){
            for(uint256 side=0;side<2;side++){
                bool south=side==1;
                uint256 token=nft.editionTokenId(island,south);
                string memory uri=nft.editionMetadataURI(island,south);
                nft.registerEdition(island,south,uri,bytes32(token));
                nft.setMintOffer(token,uri,price);
            }
        }
        // A free creator edition is deliberately excluded from paid counts.
        string memory giftUri=nft.editionMetadataURI(51,false);
        nft.registerEdition(51,false,giftUri,bytes32(uint256(101)));
        nft.issue(creator,101,giftUri);
        nft.setKeyMintEnabled(true);
        vm.stopPrank();
        assertEq(nft.issuedCount(),1);
        assertEq(pool.paidPurchases(),0);
        uint256 tokenId=0;
        for(uint256 j=0;j<5;j++){
            address buyer=ranked[j];
            uint256 cost=counts[j]*price;
            deal(address(key),buyer,cost);
            vm.startPrank(buyer);
            key.approve(address(nft),cost);
            for(uint256 k=0;k<counts[j];k++){
                tokenId++;
                string memory uri=nft.editionMetadataURI((tokenId+1)/2,tokenId%2==0);
                nft.mintWithKey(tokenId,price,keccak256(bytes(uri)),buyer);
                assertEq(nft.ownerOf(tokenId),buyer);
                assertEq(pool.paidPurchases(),tokenId);
                if(tokenId==99)assertEq(pool.openRound(),1);
            }
            vm.stopPrank();
            assertEq(key.balanceOf(buyer),0);
            assertEq(nft.balanceOf(buyer),counts[j]);
        }
        assertEq(nft.issuedCount(),101);
        assertFalse(pool.countedToken(101));
        assertEq(pool.openRound(),2);
        uint256 total=price*100;
        uint256 funds=total*15/100;
        assertEq(key.balanceOf(creator)-startingCreator,total-funds);
        assertEq(key.balanceOf(address(pool)),funds);
        assertEq(pool.liabilities(),funds);
        (uint256 roundFunds,uint256 closeBlock,bool finalized,)=pool.rounds(1);
        assertEq(roundFunds,funds);assertEq(closeBlock,block.number);assertFalse(finalized);
        vm.prank(creator);vm.expectRevert("Round not finalizable");
        pool.finalize(1,ranked,keccak256("local fork test evidence"));
        vm.roll(block.number+256);
        vm.prank(creator);pool.finalize(1,ranked,keccak256("local fork test evidence"));
        uint256[5] memory shares=[uint256(60),25,10,3,2];
        for(uint256 j=0;j<5;j++){
            uint256 prize=funds*shares[j]/100;
            assertEq(pool.claimable(ranked[j]),prize);
            vm.prank(ranked[j]);pool.claim();
            assertEq(key.balanceOf(ranked[j]),prize);
            assertEq(pool.claimable(ranked[j]),0);
            assertEq(key.balanceOf(address(pool)),pool.liabilities());
        }
        assertEq(pool.liabilities(),0);
        assertEq(key.balanceOf(address(pool)),0);
        assertEq(pool.claimable(creator),0);
        (uint256 carry,,,)=pool.rounds(2);assertEq(carry,0);
    }
}
