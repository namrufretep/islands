// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IslandsRewardLaunchBase} from "./IslandsRewardLaunchBase.sol";
import {IslandsRewardPool} from "./IslandsRewardPool.sol";

/// @notice NEW, unapproved launch candidate. Never substitute for pinned IslandsRewardLaunchBase bytecode.
contract IslandsRewardLaunch is IslandsRewardLaunchBase {
    IslandsRewardPool public immutable rewardPool;
    constructor(address rankingVerifier) {
        require(rankingVerifier==CREATOR,"Creator approval only");
        rewardPool=new IslandsRewardPool(KEY,address(this),CREATOR,rankingVerifier);
    }
    function _settleProceeds(address from,uint256 tokenId,uint256 price) internal override {
        uint256 poolAmount=rewardPool.contribution(price);
        _payExact(from,MINT_PROCEEDS_RECIPIENT,price-poolAmount);
        if(poolAmount!=0)_payExact(from,address(rewardPool),poolAmount);
        rewardPool.recordPurchase(tokenId,price);
    }
}
