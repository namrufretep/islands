// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IslandsFlexibleLaunchBase} from "./IslandsFlexibleLaunchBase.sol";
import {IslandsFlexibleRewardPool} from "./IslandsFlexibleRewardPool.sol";
/// @notice Unapproved new deployment candidate. Never substitutes for deployed v1.
contract IslandsFlexibleLaunch is IslandsFlexibleLaunchBase {
    IslandsFlexibleRewardPool public immutable rewardPool;
    constructor(){rewardPool=new IslandsFlexibleRewardPool(address(this),CREATOR);}
    function _settleProceeds(address from,uint256 tokenId,address paymentToken,uint256 price) internal override {
        uint256 amount=rewardPool.contribution(price);
        if(price!=amount)_payExact(paymentToken,from,MINT_PROCEEDS_RECIPIENT,price-amount);
        if(amount!=0)_payExact(paymentToken,from,address(rewardPool),amount);
        rewardPool.recordPurchase(tokenId,paymentToken,price);
    }
}
