// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IIslandCollection is IERC721 {
    function owner() external view returns (address);
    function editions(uint256 id) external view returns (bytes32, bytes32);
    function keyMintEnabled() external view returns (bool);
    function randomMintEnabled() external view returns (bool);
    function pendingDraws() external view returns (uint256);
}

/// Separate, non-upgradeable auction escrow. Only accepts fresh collection issues.
/// Publishing means issuing the reserved NFT here after its public preview goes live.
contract IslandReservations is IERC721Receiver, ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    IIslandCollection public constant COLLECTION =
        IIslandCollection(address(bytes20(hex"a974c0e96393c6daf054fe0d7a9f16112eac0c8f")));
    address public constant CREATOR = address(bytes20(hex"fc5708cb64604dcf6f62de5d63a051ed577e10c1"));
    uint256 public constant FIRST = 210000;
    uint256 public constant STEP = 50000;
    uint256 public constant DELIVERY_WINDOW = 30 days;

    struct Lot {
        uint64 geoId;
        uint64 deliverBy;
        uint64 endsAt;
        bool closed;
        address bidder;
        uint256 price;
    }
    mapping(uint256 => Lot) public lots;
    mapping(uint64 => uint256) public islandFor;
    mapping(address => uint256) public credit;
    uint256[] public islands;
    event Opened(uint64 indexed geoId, uint256 indexed islandId, uint64 deliverBy);
    event Bid(uint256 indexed tokenId, address indexed bidder, uint256 amount, uint64 endsAt);
    event Published(uint256 indexed tokenId, uint64 endsAt);
    event Closed(uint256 indexed tokenId, address indexed winner, uint256 price);
    event Credited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    constructor() {
        require(block.chainid == 8453 && address(USDC).code.length > 0 && COLLECTION.owner() == CREATOR);
    }

    function count() external view returns (uint256) {
        return islands.length;
    }

    function registered(uint256 tokenId) public view returns (bool) {
        (bytes32 metadata, bytes32 image) = COLLECTION.editions(tokenId);
        return metadata != bytes32(0) || image != bytes32(0);
    }

    function open(uint64 geoId, uint256 islandId) external nonReentrant {
        require(msg.sender == CREATOR && COLLECTION.owner() == CREATOR, "creator only");
        require(geoId != 0 && islandFor[geoId] == 0 && islandId > 529 && islandId <= 999999, "invalid mapping");
        uint64 until = uint64(block.timestamp + DELIVERY_WINDOW);
        uint256 south = islandId * 2;
        require(lots[south].geoId == 0 && !registered(south) && !registered(south - 1), "existing edition");
        lots[south - 1] = Lot(geoId, until, 0, false, address(0), 0);
        lots[south] = Lot(geoId, until, 0, false, address(0), 0);
        islandFor[geoId] = islandId;
        islands.push(islandId);
        emit Opened(geoId, islandId, until);
    }

    function _credit(address who, uint256 amount) private {
        credit[who] += amount;
        emit Credited(who, amount);
    }

    function bid(uint256 id, uint256 amount, uint256 expectedPrice, uint64 expectedEnd) external nonReentrant {
        Lot storage l = lots[id];
        require(!l.closed && l.price == expectedPrice && l.endsAt == expectedEnd, "stale bid");
        require(msg.sender != l.bidder && msg.sender != CREATOR, "ineligible");
        if (l.endsAt == 0) {
            require(block.timestamp < l.deliverBy, "expired");
            // An unreserved, registered variant belongs to the public mint.
            if (l.bidder == address(0)) require(!registered(id), "public mint");
        } else {
            require(block.timestamp < l.endsAt, "ended");
            l.endsAt = uint64(block.timestamp + 1 hours);
        }
        require(amount >= (l.price == 0 ? FIRST : l.price + STEP) && amount % 10000 == 0, "bid in cents");
        uint256 beforeBalance = USDC.balanceOf(address(this));
        USDC.safeTransferFrom(msg.sender, address(this), amount);
        require(USDC.balanceOf(address(this)) >= beforeBalance + amount);
        if (l.price != 0) _credit(l.bidder, l.price);
        l.bidder = msg.sender;
        l.price = amount;
        emit Bid(id, msg.sender, amount, l.endsAt);
    }

    function onERC721Received(address operator, address from, uint256 id, bytes calldata)
        external
        nonReentrant
        returns (bytes4)
    {
        require(msg.sender == address(COLLECTION) && operator == CREATOR && from == address(0), "issue only");
        require(
            !COLLECTION.keyMintEnabled() && !COLLECTION.randomMintEnabled() && COLLECTION.pendingDraws() == 0,
            "close mint first"
        );
        Lot storage l = lots[id];
        require(l.price > 0 && !l.closed && l.endsAt == 0 && block.timestamp < l.deliverBy, "no reservation");
        require(COLLECTION.ownerOf(id) == address(this));
        l.endsAt = uint64(block.timestamp + 1 hours);
        emit Published(id, l.endsAt);
        return IERC721Receiver.onERC721Received.selector;
    }

    // Anyone can deliver to the winner. The winner can instead choose a compatible wallet.
    function settle(uint256 id, address recipient) external nonReentrant {
        Lot storage l = lots[id];
        require(!l.closed && l.endsAt != 0 && block.timestamp >= l.endsAt, "not ended");
        require(recipient == l.bidder || msg.sender == l.bidder, "winner only");
        require(recipient != address(this) && recipient != address(0));
        l.closed = true;
        _credit(CREATOR, l.price);
        COLLECTION.safeTransferFrom(address(this), recipient, id);
        emit Closed(id, l.bidder, l.price);
    }

    function expire(uint256 id) external nonReentrant {
        Lot storage l = lots[id];
        require(l.geoId != 0 && !l.closed && l.endsAt == 0 && block.timestamp >= l.deliverBy, "not expired");
        l.closed = true;
        if (l.price != 0) _credit(l.bidder, l.price);
        emit Closed(id, address(0), 0);
    }

    function withdraw() external nonReentrant {
        uint256 amount = credit[msg.sender];
        require(amount > 0, "no credit");
        delete credit[msg.sender];
        USDC.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }
}
