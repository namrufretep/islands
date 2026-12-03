// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
/// @notice Versioned reward rules, immutable per open/closed round; separate ERC20 accounting.
contract IslandsFlexibleRewardPool is ReentrancyGuard {
    error ErrInvalidConfiguration();
    error ErrInvalidPurchase();
    error ErrInvalidToken();
    error ErrPoolUnderfunded();
    error ErrCreatorApprovalOnly();
    error ErrRoundNotFinalizable();
    error ErrIneligibleWinner();
    error ErrDuplicateWinner();
    error ErrNoReward();
    error ErrInexactReward();

    using SafeERC20 for IERC20;
    address public immutable collection;
    address public immutable creator;
    address[] public tokens;
    mapping(address=>bool) public knownToken;
    uint256 public paidPurchases;
    uint256 public openRound=1;
    struct Policy {uint16 bps;uint32 target;uint8 count;uint16[10] shares;uint256 startPaid;}
    mapping(uint256=>Policy) private policies;
    event RewardPolicyScheduled(uint256 indexed round,uint16 contributionBps,uint32 target,uint16[] shares);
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
    constructor(address collection_,address creator_){
        if(!(collection_!=address(0)&&creator_!=address(0)&&creator_!=collection_)) revert ErrInvalidConfiguration();
        collection=collection_;creator=creator_;
        Policy storage p=policies[1];p.bps=1500;p.target=100;p.count=5;
        p.shares[0]=6000;p.shares[1]=2500;p.shares[2]=1000;p.shares[3]=300;p.shares[4]=200;
    }
    // Zero bps pauses new contributions, not purchase counting or existing claims.
    // The currently open round can never be changed; schedule the following round.
    function configureNextRound(uint256 expectedOpenRound,uint16 bps,uint32 target,uint16[] calldata shares) external nonReentrant {
        if(msg.sender!=creator) revert ErrCreatorApprovalOnly();
        if(expectedOpenRound!=openRound||bps>10000||target==0||target>100000||shares.length==0||shares.length>10) revert ErrInvalidConfiguration();
        uint256 sum=0;
        Policy storage p=policies[openRound+1];p.bps=bps;p.target=target;p.count=uint8(shares.length);
        for(uint256 i;i<10;i++){
            uint16 share=i<shares.length?shares[i]:0;
            if(i<shares.length&&share==0) revert ErrInvalidConfiguration();
            p.shares[i]=share;sum+=share;
        }
        if(sum!=10000) revert ErrInvalidConfiguration();
        emit RewardPolicyScheduled(openRound+1,bps,target,shares);
    }
    function roundPolicy(uint256 id) external view returns(uint16 bps,uint32 target,uint16[] memory shares,uint256 startPaid){
        Policy storage p=policies[id];shares=new uint16[](p.count);
        for(uint256 i;i<p.count;i++)shares[i]=p.shares[i];
        return(p.bps,p.target,shares,p.startPaid);
    }
    function contribution(uint256 amount) public view returns(uint256){return Math.mulDiv(amount,policies[openRound].bps,10000);}

    function recordPurchase(uint256 id,address token,uint256 price) external nonReentrant {
        if(!(msg.sender==collection&&id!=0&&!countedToken[id]&&price>0)) revert ErrInvalidPurchase();
        if(!knownToken[token]){if(!(tokens.length<3&&token.code.length!=0)) revert ErrInvalidToken();knownToken[token]=true;tokens.push(token);}
        uint256 amount=contribution(price);
        if(!(IERC20(token).balanceOf(address(this))>=liabilities[token]+amount)) revert ErrPoolUnderfunded();
        uint256 round=openRound;countedToken[id]=true;liabilities[token]+=amount;funds[round][token]+=amount;paidPurchases++;
        emit PurchaseRecorded(round,id,token,price,amount);
        if(paidPurchases-policies[round].startPaid==policies[round].target){
            rounds[round].closeBlock=block.number;emit RoundClosed(round,block.number);
            openRound=round+1;
            if(policies[openRound].target==0)policies[openRound]=policies[round];
            policies[openRound].startPaid=paidPurchases;
        }
    }
    function finalize(uint256 id,address[] calldata ranked,bytes32 evidenceHash) external nonReentrant {
        if(!(msg.sender==creator)) revert ErrCreatorApprovalOnly();
        Round storage r=rounds[id];if(!(r.closeBlock!=0&&!r.finalized&&block.number>=r.closeBlock+256&&evidenceHash!=bytes32(0))) revert ErrRoundNotFinalizable();
        Policy storage p=policies[id];
        if(ranked.length!=p.count) revert ErrInvalidConfiguration();
        bool empty=false;
        for(uint256 i;i<ranked.length;i++){
            address winner=ranked[i];if(winner==address(0)){empty=true;continue;}
            if(!(!empty&&winner!=creator&&winner!=collection&&winner!=address(this))) revert ErrIneligibleWinner();
            for(uint256 j;j<i;j++)if(!(ranked[j]!=winner)) revert ErrDuplicateWinner();
            winners[id][i+1]=winner;
        }
        r.finalized=true;r.evidenceHash=evidenceHash;
        for(uint256 t;t<tokens.length;t++){
            address token=tokens[t];uint256 amount=funds[id][token];uint256 allocated=0;
            for(uint256 i;i<ranked.length;i++){
                if(ranked[i]==address(0))continue;
                uint256 prize=Math.mulDiv(amount,p.shares[i],10000);claimable[ranked[i]][token]+=prize;allocated+=prize;
                emit PrizeAllocated(id,token,ranked[i],i+1,prize);
            }
            funds[openRound][token]+=amount-allocated;
        }
        emit RoundFinalized(id,evidenceHash);
    }
    function claim(address token) external nonReentrant {
        uint256 amount=claimable[msg.sender][token];if(!(amount!=0)) revert ErrNoReward();
        claimable[msg.sender][token]=0;liabilities[token]-=amount;
        IERC20 asset=IERC20(token);uint256 a=asset.balanceOf(address(this));uint256 b=asset.balanceOf(msg.sender);
        asset.safeTransfer(msg.sender,amount);
        if(!(asset.balanceOf(address(this))+amount==a&&asset.balanceOf(msg.sender)==b+amount)) revert ErrInexactReward();
        emit PrizeClaimed(msg.sender,token,amount);
    }
}
