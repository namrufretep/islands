// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {IslandsRewardLaunch} from "../contracts/IslandsRewardLaunch.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IslandsRewardLaunchBase,IIslandsEntropy} from "../contracts/IslandsRewardLaunchBase.sol";

/// @notice Executes the actual deployed KEY transfer code on a LOCAL Base fork only.
contract IslandsRewardLaunchForkTest is Test {
    function testRealKEYPaymentOnLocalBaseFork() public {
        string memory url=vm.envOr("ISLANDS_BASE_FORK_URL",string(""));
        if(bytes(url).length==0){vm.skip(true);return;}
        vm.createSelectFork(url);
        assertEq(block.chainid,8453);
        address creator=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
        IERC20 key=IERC20(address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07")));
        address buyer=address(0xABCD1234);
        IslandsRewardLaunch nft=new IslandsRewardLaunch(address(0xC1));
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
        vm.createSelectFork(url);
        address source=address(bytes20(hex"6e7d74fa7d5c90fef9f0512987605a6d546181bb"));
        address provider=address(bytes20(hex"52deaa1c84233f7bb8c8a45baede41091c616506"));
        address creator=address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
        address buyer=address(0xABCD1234);
        IERC20 key=IERC20(address(bytes20(hex"b0ca1e094a1779018b194ac6151ece8d6f05db07")));
        assertGt(source.code.length,0);
        IslandsRewardLaunch nft=new IslandsRewardLaunch(address(0xC1));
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
}
