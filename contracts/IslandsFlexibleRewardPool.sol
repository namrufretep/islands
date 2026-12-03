// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
/// @notice One common 100-purchase round; separate accounting and payouts per ERC20.
contract IslandsFlexibleRewardPool is ReentrancyGuard {
    using SafeERC20 for IERC20;
    address public immutable collection;
    address public immutable creator;
    address[] public tokens;
    mapping(address=>bool) public knownToken;
    uint256 public paidPurchases;
    mapping(address=>uint256) public liabilities;
    struct Round {uint256 closeBlock;bool finalized;bytes32 evidenceHash;}
    mapping(uint256=>Round) public rounds;
    mapping(uint256=>mapping(address=>uint256)) public funds;
    mapping(address=>mapping(address=>uint256)) public claimable;
    mapping(uint256=>bool) public countedToken;
    mapping(uint256=>mapping(uint256=>address)) public winners;
    event PurchaseRecorded(uint256 indexed round,uint256 indexed tokenId,address indexed paymentToken,uint256 price,uint256 contribution);
    event RoundClosed(uint256 indexed round,uint256 snapshotBlock);
    event RoundFinalized(uint256 indexed round,bytes32 evidenceHash);
    event PrizeAllocated(uint256 indexed round,address indexed paymentToken,address indexed winner,uint256 rank,uint256 amount);
    event PrizeClaimed(address indexed winner,address indexed paymentToken,uint256 amount);
    constructor(address collection_,address creator_){require(collection_!=address(0)&&creator_!=address(0)&&creator_!=collection_,"Invalid configuration");collection=collection_;creator=creator_;}
    function contribution(uint256 amount) public pure returns(uint256){return Math.mulDiv(amount,15,100);}
    function openRound() public view returns(uint256){return paidPurchases/100+1;}
    function recordPurchase(uint256 id,address token,uint256 price) external nonReentrant {
        require(msg.sender==collection&&id!=0&&!countedToken[id]&&price>0,"Invalid purchase");
        if(!knownToken[token]){require(tokens.length<3&&token.code.length!=0,"Invalid token");knownToken[token]=true;tokens.push(token);}
        uint256 amount=contribution(price);
        require(IERC20(token).balanceOf(address(this))>=liabilities[token]+amount,"Pool underfunded");
        uint256 round=openRound();countedToken[id]=true;liabilities[token]+=amount;funds[round][token]+=amount;paidPurchases++;
        emit PurchaseRecorded(round,id,token,price,amount);
        if(paidPurchases%100==0){rounds[round].closeBlock=block.number;emit RoundClosed(round,block.number);}
    }
    function finalize(uint256 id,address[5] calldata ranked,bytes32 evidenceHash) external nonReentrant {
        require(msg.sender==creator,"Creator approval only");
        Round storage r=rounds[id];require(r.closeBlock!=0&&!r.finalized&&block.number>=r.closeBlock+256&&evidenceHash!=bytes32(0),"Round not finalizable");
        bool empty;
        for(uint256 i;i<5;i++){
            address winner=ranked[i];if(winner==address(0)){empty=true;continue;}
            require(!empty&&winner!=creator&&winner!=collection&&winner!=address(this),"Ineligible winner");
            for(uint256 j;j<i;j++)require(ranked[j]!=winner,"Duplicate winner");
            winners[id][i+1]=winner;
        }
        r.finalized=true;r.evidenceHash=evidenceHash;
        uint256[5] memory shares=[uint256(60),25,10,3,2];
        for(uint256 t;t<tokens.length;t++){
            address token=tokens[t];uint256 amount=funds[id][token];uint256 allocated;
            for(uint256 i;i<5;i++){
                if(ranked[i]==address(0))continue;
                uint256 prize=Math.mulDiv(amount,shares[i],100);claimable[ranked[i]][token]+=prize;allocated+=prize;
                emit PrizeAllocated(id,token,ranked[i],i+1,prize);
            }
            funds[openRound()][token]+=amount-allocated;
        }
        emit RoundFinalized(id,evidenceHash);
    }
    function claim(address token) external nonReentrant {
        uint256 amount=claimable[msg.sender][token];require(amount!=0,"No reward");
        claimable[msg.sender][token]=0;liabilities[token]-=amount;
        IERC20 asset=IERC20(token);uint256 a=asset.balanceOf(address(this));uint256 b=asset.balanceOf(msg.sender);
        asset.safeTransfer(msg.sender,amount);
        require(asset.balanceOf(address(this))+amount==a&&asset.balanceOf(msg.sender)==b+amount,"Inexact reward");
        emit PrizeClaimed(msg.sender,token,amount);
    }
}
