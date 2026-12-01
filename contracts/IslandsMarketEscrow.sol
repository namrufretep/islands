// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IslandsFees} from "./IslandsFees.sol";

/// @notice Separate, unapproved marketplace candidate. Swap makers fund their own fee
/// at offer creation; acceptance never pulls KEY from the maker's wallet.
contract IslandsMarketEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC721 public immutable collection;
    IERC20 public immutable key;
    uint256 public immutable swapFee;
    uint256 public escrowLiabilities;
    struct Sale { address seller; uint256 price; uint256 deadline; }
    struct Swap { address maker; address taker; uint256 offered; uint256 wanted; uint256 deadline; }
    mapping(uint256=>Sale) public sales;
    mapping(uint256=>Swap) public swaps;
    mapping(address=>uint256) public refunds;
    uint256 public nextSwap;
    event Sold(uint256 indexed id,address indexed seller,address indexed buyer,uint256 price,uint256 royalty);
    event SwapOffered(uint256 indexed id,address indexed maker,address indexed taker,uint256 offered,uint256 wanted,uint256 deadline,uint256 escrow);
    event Swapped(uint256 indexed offerId,address indexed maker,address indexed taker);
    event SwapReleased(uint256 indexed offerId,address indexed maker,uint256 refund);
    event RefundWithdrawn(address indexed maker,uint256 amount);
    constructor(address nft) {
        require(nft.code.length>0,"Invalid NFT");
        collection=IERC721(nft);
        key=IERC20(IslandsFees.KEY);
        uint8 decimals=IERC20Metadata(IslandsFees.KEY).decimals();
        require(decimals<=30,"Invalid decimals");
        swapFee=IslandsFees.SWAP_KEY_PER_PARTICIPANT*10**uint256(decimals);
    }
    function _pull(address to,uint256 amount) internal {
        if(amount==0||msg.sender==to)return;
        uint256 beforeFrom=key.balanceOf(msg.sender);
        uint256 beforeTo=key.balanceOf(to);
        key.safeTransferFrom(msg.sender,to,amount);
        require(key.balanceOf(msg.sender)+amount==beforeFrom&&key.balanceOf(to)==beforeTo+amount,"Inexact payment");
    }
    function _push(address to,uint256 amount) internal {
        uint256 beforeFrom=key.balanceOf(address(this));
        uint256 beforeTo=key.balanceOf(to);
        key.safeTransfer(to,amount);
        require(key.balanceOf(address(this))+amount==beforeFrom&&key.balanceOf(to)==beforeTo+amount,"Inexact payout");
    }
    function list(uint256 id,uint256 price,uint256 deadline) external nonReentrant {
        require(collection.ownerOf(id)==msg.sender&&price>=10&&deadline>block.timestamp,"Invalid listing");
        sales[id]=Sale(msg.sender,price,deadline);
    }
    function cancelSale(uint256 id) external nonReentrant {
        require(sales[id].seller==msg.sender,"Not seller");
        delete sales[id];
    }
    function buy(uint256 id,address expectedSeller,uint256 expectedPrice) external nonReentrant {
        Sale memory s=sales[id];
        require(s.seller!=address(0)&&s.seller==expectedSeller&&s.price==expectedPrice&&s.deadline>=block.timestamp,"Listing changed");
        require(msg.sender!=s.seller&&collection.ownerOf(id)==s.seller,"Invalid owner");
        delete sales[id];
        uint256 fee=IslandsFees.royalty(s.price);
        _pull(IslandsFees.ROYALTY_RECIPIENT,fee);
        _pull(s.seller,s.price-fee);
        collection.safeTransferFrom(s.seller,msg.sender,id);
        emit Sold(id,s.seller,msg.sender,s.price,fee);
    }
    function offerSwap(address taker,uint256 offered,uint256 wanted,uint256 deadline) external nonReentrant returns(uint256 id) {
        require(taker!=msg.sender&&taker!=address(0)&&offered!=wanted&&deadline>block.timestamp,"Invalid offer");
        require(msg.sender!=IslandsFees.CREATOR&&taker!=IslandsFees.CREATOR,"Creator swap unsupported");
        require(collection.ownerOf(offered)==msg.sender&&collection.ownerOf(wanted)==taker,"Invalid owners");
        id=++nextSwap;
        swaps[id]=Swap(msg.sender,taker,offered,wanted,deadline);
        escrowLiabilities+=swapFee;
        _pull(address(this),swapFee);
        emit SwapOffered(id,msg.sender,taker,offered,wanted,deadline,swapFee);
    }
    function cancelSwap(uint256 id) external nonReentrant {
        Swap memory s=swaps[id];
        require(s.maker!=address(0)&&(msg.sender==s.maker||block.timestamp>s.deadline),"Not maker or expired");
        delete swaps[id];
        refunds[s.maker]+=swapFee;
        emit SwapReleased(id,s.maker,swapFee);
    }
    function withdrawRefund() external nonReentrant {
        uint256 amount=refunds[msg.sender];
        require(amount>0,"No refund");
        refunds[msg.sender]=0;
        escrowLiabilities-=amount;
        _push(msg.sender,amount);
        emit RefundWithdrawn(msg.sender,amount);
    }
    function acceptSwap(uint256 id) external nonReentrant {
        Swap memory s=swaps[id];
        require(s.taker==msg.sender&&s.deadline>=block.timestamp,"Invalid offer");
        require(collection.ownerOf(s.offered)==s.maker&&collection.ownerOf(s.wanted)==msg.sender,"Owner changed");
        delete swaps[id];delete sales[s.offered];delete sales[s.wanted];
        escrowLiabilities-=swapFee;
        _push(IslandsFees.CREATOR,swapFee);
        _pull(IslandsFees.CREATOR,swapFee);
        collection.safeTransferFrom(s.maker,msg.sender,s.offered);
        collection.safeTransferFrom(msg.sender,s.maker,s.wanted);
        emit Swapped(id,s.maker,msg.sender);
    }
}
