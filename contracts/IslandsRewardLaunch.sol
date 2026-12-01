// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IslandsLaunch} from "./IslandsLaunch.sol";
import {IslandsRewardPool} from "./IslandsRewardPool.sol";

/// @notice NEW, unapproved launch candidate. Never substitute for pinned IslandsLaunch bytecode.
contract IslandsRewardLaunch is IslandsLaunch {
    IslandsRewardPool public immutable rewardPool;
    constructor(address rankingVerifier) {
        rewardPool=new IslandsRewardPool(KEY,address(this),CREATOR,rankingVerifier);
    }
    function _settleProceeds(address from,uint256 tokenId,uint256 price) internal override {
        uint256 poolAmount=rewardPool.contribution(price);
        _payExact(from,MINT_PROCEEDS_RECIPIENT,price-poolAmount);
        if(poolAmount!=0)_payExact(from,address(rewardPool),poolAmount);
        rewardPool.recordPurchase(tokenId,price);
    }
}
