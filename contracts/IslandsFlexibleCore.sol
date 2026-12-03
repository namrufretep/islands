// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {IslandsFees} from "./IslandsFees.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Shared mint implementation; deployment wrappers fix network-specific settings.
abstract contract IslandsFlexibleCore is ERC721, ERC2981, Ownable, ReentrancyGuard {
    error ErrInvalidConfiguration();
    error ErrEmptyCollectionURI();
    error ErrInvalidMintOffer();
    error ErrAlreadyMinted();
    error ErrInexactPayment();
    error ErrInvalidIsland();

    using SafeERC20 for IERC20;
    address public immutable CREATOR;
    address public immutable MINT_PROCEEDS_RECIPIENT;
    address public immutable KEY;
    address public immutable ROYALTY_RECIPIENT;
    uint96 public constant CREATOR_FEE_BPS = 1000;
    string internal collectionMetadataURI = "https://islands-kappa.vercel.app/nft/collection.json";
    event ContractURIUpdated();
    event KeyMintEnabled(bool enabled);
    event MintOfferUpdated(uint256 indexed tokenId,bool listed,bytes32 metadataHash);
    event PaidMint(uint256 indexed tokenId,address indexed payer,address indexed recipient,address paymentToken,uint256 price,address payout);
    struct MintOffer { bool listed; string metadataURI; }
    // Prices are in KEY base units. Never trust client-supplied staking counts.
    mapping(uint256 => MintOffer) public mintOffers;
    bool public keyMintEnabled;
    // Monotonic total issuance: verifies complete historical Transfer reconstruction.
    uint256 public issuedCount;
    mapping(uint256 => string) private metadata;
    constructor(address key,address creator,address payout,address royaltyRecipient,string memory name_,string memory symbol_) ERC721(name_, symbol_) Ownable(creator) {
        if(!(key != address(0) && creator != address(0) && payout != address(0) && royaltyRecipient != address(0))) revert ErrInvalidConfiguration();
        KEY = key;
        CREATOR = creator;
        MINT_PROCEEDS_RECIPIENT = payout;
        ROYALTY_RECIPIENT = royaltyRecipient;
        _setDefaultRoyalty(royaltyRecipient, CREATOR_FEE_BPS);
    }
    /// @notice Fixed 10% ERC-2981 royalty. Divide directly to avoid overflow
    /// in the pinned OpenZeppelin 5.2.0 multiplication for large sale prices.
    /// No per-token or mutable royalty settings are exposed by this collection.
    function royaltyInfo(uint256, uint256 salePrice) public view override returns (address, uint256) {
        return (ROYALTY_RECIPIENT, IslandsFees.royalty(salePrice));
    }
    function contractURI() external view returns (string memory) {
        return collectionMetadataURI;
    }
    function setContractURI(string calldata uri) external onlyOwner {
        if(!(bytes(uri).length != 0)) revert ErrEmptyCollectionURI();
        collectionMetadataURI = uri;
        emit ContractURIUpdated();
    }
    function setKeyMintEnabled(bool enabled) external onlyOwner {
        keyMintEnabled = enabled;
        emit KeyMintEnabled(enabled);
    }
    function setMintOffer(uint256 tokenId,string calldata uri) external onlyOwner nonReentrant { _list(tokenId,uri); }
    function _list(uint256 tokenId,string memory uri) internal {
        _validateEdition(tokenId,uri);
        if(!(tokenId != 0 && bytes(uri).length != 0)) revert ErrInvalidMintOffer();
        if(!(_ownerOf(tokenId) == address(0))) revert ErrAlreadyMinted();
        _onOfferChange(tokenId,true);
        mintOffers[tokenId] = MintOffer(true,uri);
        emit MintOfferUpdated(tokenId,true,keccak256(bytes(uri)));
    }
    function cancelMintOffer(uint256 tokenId) external onlyOwner nonReentrant {
        _onOfferChange(tokenId,false);
        delete mintOffers[tokenId];
        emit MintOfferUpdated(tokenId,false,bytes32(0));
    }
    function _settleMint(uint256 tokenId,address recipient,string memory uri,address paymentToken,uint256 price) internal {
        _onOfferChange(tokenId,false);
        delete mintOffers[tokenId];
        _settleProceeds(msg.sender,tokenId,paymentToken,price);
        _deliverMint(tokenId,msg.sender,recipient,uri,paymentToken,price);
    }
    function _settleProceeds(address from,uint256 tokenId,address paymentToken,uint256 price) internal virtual;
    function _payExact(address paymentToken,address from,address to,uint256 price) internal {
        IERC20 token=IERC20(paymentToken);
        uint256 beforeTo=token.balanceOf(to);
        uint256 beforeFrom=token.balanceOf(from);
        if(from==address(this)) token.safeTransfer(to,price);
        else token.safeTransferFrom(from,to,price);
        if(!(token.balanceOf(to)==beforeTo+price && token.balanceOf(from)+price==beforeFrom)) revert ErrInexactPayment();
    }
    function _deliverMint(uint256 tokenId,address payer,address recipient,string memory uri,address paymentToken,uint256 price) internal {
        metadata[tokenId]=uri;
        issuedCount++;
        _safeMint(recipient,tokenId);
        emit PaidMint(tokenId,payer,recipient,paymentToken,price,MINT_PROCEEDS_RECIPIENT);
    }
    function issue(address recipient, uint256 islandId, string calldata uri) external onlyOwner nonReentrant {
        if(!(islandId != 0 && bytes(uri).length != 0)) revert ErrInvalidIsland();
        _validateEdition(islandId,uri);
        _onOfferChange(islandId,false);
        delete mintOffers[islandId];
        metadata[islandId] = uri;
        issuedCount++;
        _safeMint(recipient, islandId);
    }
    function _onOfferChange(uint256,bool) internal virtual {}
    function _validateEdition(uint256,string memory) internal view virtual {}
    function tokenURI(uint256 islandId) public view override returns (string memory) {
        _requireOwned(islandId);
        return metadata[islandId];
    }
    function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC2981) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
