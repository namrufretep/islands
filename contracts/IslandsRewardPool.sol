// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Segregated KEY accounting for completed primary mints only.
/// @dev Ranking is attested by an immutable external verifier, NOT proven onchain.
/// A separate security review of the verifier and deployment is mandatory.
contract IslandsRewardPool is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public immutable key;
    address public immutable collection;
    address public immutable creator;
    address public immutable rankingVerifier;
    uint256 public constant ROUND_SIZE = 100;
    uint256 public constant FINALITY_DELAY = 256;
    uint256 public paidPurchases;
    uint256 public liabilities;
    struct Round { uint256 funds; uint256 closeBlock; bool finalized; bytes32 evidenceHash; }
    mapping(uint256 => Round) public rounds;
    mapping(address => uint256) public claimable;
    mapping(uint256 => bool) public countedToken;
    mapping(uint256 => mapping(uint256 => address)) public winners;
    event PurchaseRecorded(uint256 indexed round,uint256 indexed tokenId,uint256 price,uint256 contribution);
    event RoundClosed(uint256 indexed round,uint256 snapshotBlock,uint256 funds);
    event RoundFinalized(uint256 indexed round,bytes32 evidenceHash,uint256 carried);
    event PrizeAllocated(uint256 indexed round,uint256 rank,address indexed winner,uint256 amount);
    event PrizeClaimed(address indexed winner,uint256 amount);
    constructor(address key_,address collection_,address creator_,address verifier_) {
        require(key_!=address(0)&&collection_!=address(0)&&creator_!=address(0)&&verifier_!=address(0)&&verifier_!=creator_&&verifier_!=collection_,"Invalid reward configuration");
        key=IERC20(key_);collection=collection_;creator=creator_;rankingVerifier=verifier_;
    }
    function contribution(uint256 actualPrice) public pure returns(uint256) { return Math.mulDiv(actualPrice,15,100); }
    function openRound() public view returns(uint256) { return paidPurchases/ROUND_SIZE+1; }
    /// @dev The collection must transfer contribution before calling this method in the same transaction.
    function recordPurchase(uint256 tokenId,uint256 actualPrice) external nonReentrant {
        require(msg.sender==collection&&tokenId!=0&&!countedToken[tokenId]&&actualPrice>0,"Invalid purchase");
        uint256 amount=contribution(actualPrice);
        require(key.balanceOf(address(this))>=liabilities+amount,"Pool underfunded");
        uint256 id=openRound(); countedToken[tokenId]=true; liabilities+=amount;
        rounds[id].funds+=amount; paidPurchases++;
        emit PurchaseRecorded(id,tokenId,actualPrice,amount);
        if(paidPurchases%ROUND_SIZE==0){rounds[id].closeBlock=block.number;emit RoundClosed(id,block.number,rounds[id].funds);}
    }
    /// @notice Verifier attests the end-of-block ownership ranking and an externally reproducible evidence file.
    /// Empty trailing slots and integer rounding residue carry to the round open at finalization.
    function finalize(uint256 id,address[5] calldata ranked,bytes32 evidenceHash) external nonReentrant {
        require(msg.sender==rankingVerifier,"Ranking verifier only");
        Round storage r=rounds[id];
        require(r.closeBlock!=0&&!r.finalized&&block.number>=r.closeBlock+FINALITY_DELAY&&evidenceHash!=bytes32(0),"Round not finalizable");
        uint256[5] memory shares=[uint256(60),25,10,3,2];
        uint256 allocated=0; bool empty=false;
        r.finalized=true;r.evidenceHash=evidenceHash;
        for(uint256 i;i<5;i++){
            address winner=ranked[i];
            if(winner==address(0)){empty=true;continue;}
            require(!empty&&winner!=creator&&winner!=collection&&winner!=address(this),"Ineligible winner");
            for(uint256 j;j<i;j++)require(ranked[j]!=winner,"Duplicate winner");
            uint256 amount=Math.mulDiv(r.funds,shares[i],100);
            winners[id][i+1]=winner;claimable[winner]+=amount;allocated+=amount;
            emit PrizeAllocated(id,i+1,winner,amount);
        }
        uint256 carried=r.funds-allocated;rounds[openRound()].funds+=carried;
        emit RoundFinalized(id,evidenceHash,carried);
    }
    function claim() external nonReentrant {
        uint256 amount=claimable[msg.sender];require(amount!=0,"No reward");
        claimable[msg.sender]=0;liabilities-=amount;
        uint256 beforePool=key.balanceOf(address(this));uint256 beforeWinner=key.balanceOf(msg.sender);
        key.safeTransfer(msg.sender,amount);
        require(key.balanceOf(address(this))+amount==beforePool&&key.balanceOf(msg.sender)==beforeWinner+amount,"Incomplete reward");
        emit PrizeClaimed(msg.sender,amount);
    }
}
