// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IslandsCore} from "./IslandsCore.sol";
import {IslandsFees} from "./IslandsFees.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

// ABI-compatible subset of the Chainlink VRF v2.5 subscription coordinator.
interface IIslandsVRF {
    struct RandomWordsRequest { bytes32 keyHash; uint256 subId; uint16 requestConfirmations; uint32 callbackGasLimit; uint32 numWords; bytes extraArgs; }
    function requestRandomWords(RandomWordsRequest calldata req) external returns(uint256 requestId);
}
/// @notice Base launch candidate: direct and asynchronous random mints with authenticated staking discounts.
/// @dev VRF and staking verifier must be configured and tested before production use.
contract IslandsLaunch is IslandsCore, EIP712 {
    uint256 public constant CHAIN_ID = 8453;
    uint256 public constant DIRECT_PRICE = 750000 ether;
    uint256 public constant BLIND_PRICE = 250000 ether;
    uint256 public constant REGIONAL_PRICE = 500000 ether;
    bytes32 public constant RANDOM_QUOTE_TYPEHASH = keccak256("RandomMintQuote(address payer,address recipient,bytes32 region,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion)");
    struct RandomMintQuote { address payer; address recipient; bytes32 region; uint256 basePrice; uint256 stakedKeys; uint256 stakeBlock; uint256 issuedAt; uint256 deadline; uint256 nonce; uint256 verifierVersion; }
    struct Draw { uint256 id; uint256 vrfId; address payer; address recipient; bytes32 region; uint256 price; uint256 word; bool ready; }
    struct Claim { uint256 tokenId; address payer; address recipient; uint256 price; }
    mapping(uint256=>bytes32) public editionRegion;
    mapping(bytes32=>uint256[]) private pools;
    mapping(bytes32=>mapping(uint256=>uint256)) private poolIndex;
    mapping(uint256=>bool) public reservedEdition;
    mapping(uint256=>Claim) public randomClaims;
    Draw public activeDraw;
    uint256 public drawCount;
    address public vrfCoordinator;
    bytes32 public vrfKeyHash;
    uint256 public vrfSubscription;
    uint16 public vrfConfirmations;
    uint32 public vrfCallbackGas;
    bool public vrfNativePayment;
    bool public randomMintEnabled;
    error RandomUnavailable();
    error InventoryLocked();
    error InvalidRandomConfig();
    error InvalidRandomQuote();
    error InvalidRandomClaim();
    event RandomMintRequested(uint256 indexed drawId,uint256 indexed vrfId,address indexed payer,bytes32 region,uint256 price);
    event RandomnessReceived(uint256 indexed drawId);
    event RandomMintAllocated(uint256 indexed drawId,uint256 indexed tokenId);
    event RandomMintClaimed(uint256 indexed drawId,uint256 indexed tokenId);
    event EditionRegionSet(uint256 indexed tokenId,bytes32 indexed region);
    event RandomMintEnabled(bool enabled);
    event RandomnessConfigured(address indexed coordinator,uint256 subscription);
    uint256 public constant MAX_QUOTE_AGE = 600;
    bytes32 public constant QUOTE_TYPEHASH = keccak256("MintQuote(address payer,address recipient,uint256 tokenId,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion,bytes32 metadataHash)");

    struct Edition { bytes32 metadataHash; bytes32 imageSha256; }
    struct MintQuote {
        address payer;
        address recipient;
        uint256 tokenId;
        uint256 basePrice;
        uint256 stakedKeys;
        uint256 stakeBlock;
        uint256 issuedAt;
        uint256 deadline;
        uint256 nonce;
        uint256 verifierVersion;
        bytes32 metadataHash;
    }
    mapping(uint256 => Edition) public editions;
    mapping(address => uint256) public quoteNonces;
    address public discountVerifier;
    uint256 public verifierVersion;
    event EditionRegistered(uint256 indexed tokenId,uint256 indexed islandId,bool southUp,string metadataURI,bytes32 imageSha256);
    event DiscountVerifierChanged(address indexed verifier,uint256 version);
    event StakingDiscountApplied(address indexed payer,uint256 indexed tokenId,uint256 stakedKeys,uint256 stakeBlock,uint256 price);

    constructor() IslandsCore(IslandsFees.KEY,IslandsFees.CREATOR,IslandsFees.MINT_PROCEEDS_RECIPIENT,IslandsFees.ROYALTY_RECIPIENT,"ISLANDS","ISLANDS") EIP712("ISLANDS Mint","1") {
        require(block.chainid == CHAIN_ID,"Base mainnet only");
    }

    /// @notice North-Up = 2*islandId-1; South-Up = 2*islandId. No launch supply cap.
    function editionTokenId(uint256 islandId,bool southUp) public pure returns(uint256) {
        require(islandId != 0 && islandId <= type(uint256).max / 2,"Invalid geographic ID");
        return islandId * 2 - (southUp ? 0 : 1);
    }
    function editionMetadataURI(uint256 islandId,bool southUp) public pure returns(string memory) {
        require(islandId != 0,"Invalid geographic ID");
        string memory id=Strings.toString(islandId);
        while(bytes(id).length<6) id=string.concat("0",id);
        return string.concat("https://islands-kappa.vercel.app/nft/",id,southUp ? "-S.json" : "-N.json");
    }
    /// @notice Permanently binds a canonical slot; registering does not release or mint it.
    function registerEdition(uint256 islandId,bool southUp,string calldata uri,bytes32 imageSha256) external onlyOwner {
        uint256 tokenId=editionTokenId(islandId,southUp);
        require(bytes(uri).length != 0 && imageSha256 != bytes32(0),"Invalid edition metadata");
        require(keccak256(bytes(uri)) == keccak256(bytes(editionMetadataURI(islandId,southUp))),"Wrong canonical metadata URI");
        require(editions[tokenId].metadataHash == bytes32(0),"Edition already registered");
        editions[tokenId]=Edition(keccak256(bytes(uri)),imageSha256);
        emit EditionRegistered(tokenId,islandId,southUp,uri,imageSha256);
    }
    function _validateEdition(uint256 tokenId,string memory uri) internal view override {
        bytes32 registered=editions[tokenId].metadataHash;
        require(registered != bytes32(0) && registered == keccak256(bytes(uri)),"Unregistered or changed edition");
    }
    function _validateMintPrice(uint256 price) internal pure override {
        require(price == DIRECT_PRICE,"Direct price must be 750000 KEY");
    }
    /// @notice Zero disables discounts; changing verifier also invalidates all outstanding quotes.
    function setDiscountVerifier(address verifier) external onlyOwner {
        discountVerifier=verifier;
        verifierVersion++;
        emit DiscountVerifierChanged(verifier,verifierVersion);
    }
    function directPriceForStake(uint256 verifiedStakedKeys) public pure returns(uint256) {
        return DIRECT_PRICE * (10000 - IslandsFees.discountBps(verifiedStakedKeys)) / 10000;
    }
    function quoteDigest(MintQuote calldata quote) public view returns(bytes32) {
        // The struct contains only static ABI types, in QUOTE_TYPEHASH field order.
        return _hashTypedDataV4(keccak256(abi.encode(QUOTE_TYPEHASH,quote)));
    }
    function invalidateMyQuotes() external { quoteNonces[msg.sender]++; }

    /// @notice A short-lived, buyer-bound verifier signature is required for a discount.
    /// @dev The signing service must independently verify the designated creator's staked keys.
    /// Holding liquid keys, a UI slider or self-reported counts are not eligibility proofs.
    function mintWithStakingQuote(MintQuote calldata quote,bytes calldata signature,uint256 expectedPrice) external nonReentrant {
        require(keyMintEnabled,"KEY mint disabled");
        require(quote.payer == msg.sender && quote.recipient != address(0) && msg.sender != MINT_PROCEEDS_RECIPIENT,"Invalid recipient or payer");
        require(discountVerifier != address(0) && quote.verifierVersion == verifierVersion,"Discount verifier unavailable");
        require(quote.issuedAt <= block.timestamp && quote.deadline >= block.timestamp && quote.deadline > quote.issuedAt && quote.deadline - quote.issuedAt <= MAX_QUOTE_AGE,"Expired or invalid quote");
        require(quote.stakeBlock != 0 && quote.stakeBlock <= block.number && block.number - quote.stakeBlock <= 300,"Invalid stake snapshot");
        require(quote.nonce == quoteNonces[msg.sender],"Quote nonce changed");
        require(SignatureChecker.isValidSignatureNow(discountVerifier,quoteDigest(quote),signature),"Invalid staking proof");
        MintOffer memory offer=mintOffers[quote.tokenId];
        require(offer.price != 0 && _ownerOf(quote.tokenId) == address(0),"Edition unavailable");
        require(offer.price == DIRECT_PRICE && quote.basePrice == offer.price && quote.metadataHash == keccak256(bytes(offer.metadataURI)),"Mint offer changed");
        uint256 price=directPriceForStake(quote.stakedKeys);
        require(price == expectedPrice,"Discount price changed");
        quoteNonces[msg.sender]++;
        _settleMint(quote.tokenId,quote.recipient,offer.metadataURI,price);
        emit StakingDiscountApplied(msg.sender,quote.tokenId,quote.stakedKeys,quote.stakeBlock,price);
    }

    // Region zero denotes the global pool (Discovery). Other keys denote Expedition pools.
    function setEditionRegion(uint256 tokenId,bytes32 region) external onlyOwner {
        if(activeDraw.id!=0 || reservedEdition[tokenId]) revert InventoryLocked();
        if(region==bytes32(0) || editionRegion[tokenId]!=bytes32(0) || editions[tokenId].metadataHash==bytes32(0) || mintOffers[tokenId].price!=0 || _ownerOf(tokenId)!=address(0)) revert InvalidRandomConfig();
        editionRegion[tokenId]=region;
        emit EditionRegionSet(tokenId,region);
    }
    function availableInPool(bytes32 region) external view returns(uint256) {return pools[region].length;}
    function poolTokenAt(bytes32 region,uint256 index) external view returns(uint256) {return pools[region][index];}
    function _addPool(bytes32 region,uint256 tokenId) private {
        if(poolIndex[region][tokenId]!=0) return;
        pools[region].push(tokenId);
        poolIndex[region][tokenId]=pools[region].length;
    }
    function _removePool(bytes32 region,uint256 tokenId) private {
        uint256 pos=poolIndex[region][tokenId];
        if(pos==0) return;
        uint256 last=pools[region][pools[region].length-1];
        pools[region][pos-1]=last;
        poolIndex[region][last]=pos;
        pools[region].pop();
        delete poolIndex[region][tokenId];
    }
    function _removeEdition(uint256 tokenId) private {
        _removePool(bytes32(0),tokenId);
        bytes32 region=editionRegion[tokenId];
        if(region!=bytes32(0)) _removePool(region,tokenId);
    }
    function _onOfferChange(uint256 tokenId,bool listed) internal override {
        if(activeDraw.id!=0 || reservedEdition[tokenId]) revert InventoryLocked();
        if(!listed){_removeEdition(tokenId);return;}
        _addPool(bytes32(0),tokenId);
        bytes32 region=editionRegion[tokenId];
        if(region!=bytes32(0)) _addPool(region,tokenId);
    }
    function configureRandomness(address coordinator,bytes32 keyHash,uint256 subscription,uint16 confirmations,uint32 callbackGas,bool nativePayment) external onlyOwner {
        if(activeDraw.id!=0 || randomMintEnabled) revert InventoryLocked();
        if(coordinator.code.length==0 || keyHash==bytes32(0) || subscription==0 || confirmations<3 || callbackGas<100000) revert InvalidRandomConfig();
        vrfCoordinator=coordinator;vrfKeyHash=keyHash;vrfSubscription=subscription;vrfConfirmations=confirmations;vrfCallbackGas=callbackGas;vrfNativePayment=nativePayment;
        emit RandomnessConfigured(coordinator,subscription);
    }
    function setRandomMintEnabled(bool enabled) external onlyOwner {
        if(enabled && vrfCoordinator==address(0)) revert InvalidRandomConfig();
        randomMintEnabled=enabled;
        emit RandomMintEnabled(enabled);
    }
    function randomPriceForStake(bytes32 region,uint256 verifiedStakedKeys) public pure returns(uint256) {
        return (region==bytes32(0)?BLIND_PRICE:REGIONAL_PRICE)*(10000-IslandsFees.discountBps(verifiedStakedKeys))/10000;
    }
    function randomQuoteDigest(RandomMintQuote calldata q) public view returns(bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(RANDOM_QUOTE_TYPEHASH,q)));
    }
    function requestRandomMint(bytes32 region,address recipient,uint256 expectedPrice) external nonReentrant returns(uint256) {
        if(expectedPrice!=randomPriceForStake(region,0)) revert InvalidRandomQuote();
        return _requestDraw(region,recipient,expectedPrice);
    }
    function requestRandomMintWithQuote(RandomMintQuote calldata q,bytes calldata signature,uint256 expectedPrice) external nonReentrant returns(uint256) {
        if(q.payer!=msg.sender || discountVerifier==address(0) || q.verifierVersion!=verifierVersion || q.nonce!=quoteNonces[msg.sender]) revert InvalidRandomQuote();
        if(q.issuedAt>block.timestamp || q.deadline<block.timestamp || q.deadline<=q.issuedAt || q.deadline-q.issuedAt>MAX_QUOTE_AGE || q.stakeBlock==0 || q.stakeBlock>block.number || block.number-q.stakeBlock>300) revert InvalidRandomQuote();
        if(q.basePrice!=randomPriceForStake(q.region,0) || expectedPrice!=randomPriceForStake(q.region,q.stakedKeys) || !SignatureChecker.isValidSignatureNow(discountVerifier,randomQuoteDigest(q),signature)) revert InvalidRandomQuote();
        quoteNonces[msg.sender]++;
        return _requestDraw(q.region,q.recipient,expectedPrice);
    }
    function _requestDraw(bytes32 region,address recipient,uint256 price) private returns(uint256 id) {
        if(!keyMintEnabled || !randomMintEnabled || activeDraw.id!=0 || pools[region].length==0 || recipient==address(0) || msg.sender==MINT_PROCEEDS_RECIPIENT) revert RandomUnavailable();
        id=++drawCount;
        activeDraw=Draw(id,0,msg.sender,recipient,region,price,0,false);
        _payExact(msg.sender,address(this),price);
        IIslandsVRF.RandomWordsRequest memory req=IIslandsVRF.RandomWordsRequest(vrfKeyHash,vrfSubscription,vrfConfirmations,vrfCallbackGas,1,abi.encodeWithSelector(bytes4(keccak256("VRF ExtraArgsV1")),vrfNativePayment));
        uint256 vrfId=IIslandsVRF(vrfCoordinator).requestRandomWords(req);
        if(vrfId==0) revert InvalidRandomConfig();
        activeDraw.vrfId=vrfId;
        emit RandomMintRequested(id,vrfId,msg.sender,region,price);
    }
    // Callback only stores randomness. No token transfers, mint callbacks or loops here.
    function rawFulfillRandomWords(uint256 requestId,uint256[] calldata words) external {
        if(msg.sender!=vrfCoordinator) revert InvalidRandomConfig();
        if(activeDraw.id==0 || activeDraw.vrfId==0 || activeDraw.vrfId!=requestId || activeDraw.ready || words.length!=1) return;
        activeDraw.word=words[0];activeDraw.ready=true;
        emit RandomnessReceived(activeDraw.id);
    }
    // Anyone can allocate the committed draw; inventory cannot change until this step.
    function allocateRandomMint() external nonReentrant returns(uint256 tokenId) {
        Draw memory d=activeDraw;
        if(!d.ready) revert RandomUnavailable();
        tokenId=pools[d.region][d.word%pools[d.region].length];
        _removeEdition(tokenId);
        delete mintOffers[tokenId];
        reservedEdition[tokenId]=true;
        randomClaims[d.id]=Claim(tokenId,d.payer,d.recipient,d.price);
        delete activeDraw;
        emit RandomMintAllocated(d.id,tokenId);
    }
    // Anyone can deliver to the bound recipient. Only the payer can redirect an incompatible recipient.
    // No reroll or cancellation is allowed; a delayed oracle requires an operational recovery policy before launch.
    function claimRandomMint(uint256 drawId,address recipientOverride) external nonReentrant {
        Claim memory c=randomClaims[drawId];
        if(c.tokenId==0 || (recipientOverride!=address(0) && msg.sender!=c.payer)) revert InvalidRandomClaim();
        address recipient=recipientOverride==address(0)?c.recipient:recipientOverride;
        delete randomClaims[drawId];
        reservedEdition[c.tokenId]=false;
        _payExact(address(this),MINT_PROCEEDS_RECIPIENT,c.price);
        _deliverMint(c.tokenId,c.payer,recipient,editionMetadataURI((c.tokenId+1)/2,c.tokenId%2==0),c.price);
        emit RandomMintClaimed(drawId,c.tokenId);
    }
}
