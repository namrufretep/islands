// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IslandsFlexibleCore} from "./IslandsFlexibleCore.sol";
import {IslandsFees} from "./IslandsFees.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

// ABI-compatible subset of Pyth Entropy v2. The caller pays the live native fee.
interface IIslandsFlexibleEntropy {
    // Exact static tuple layout of EntropyStructsV2.Request.
    struct Request { address provider; uint64 sequenceNumber; uint32 numHashes; bytes32 commitment; uint64 blockNumber; address requester; bool useBlockhash; uint8 callbackStatus; uint16 gasLimit10k; }
    function getRequestV2(address provider,uint64 sequenceNumber) external view returns(Request memory);
    function revealWithCallback(address provider,uint64 sequenceNumber,bytes32 userContribution,bytes32 providerContribution) external;
    function getFeeV2(address provider,uint32 gasLimit) external view returns(uint128);
    function requestV2(address provider,uint32 gasLimit) external payable returns(uint64);
}
/// @notice Base launch candidate: direct and asynchronous random mints with authenticated staking discounts.
/// @dev Pyth Entropy and staking verifier must be configured and tested before production use.
abstract contract IslandsFlexibleLaunchBase is IslandsFlexibleCore, EIP712 {
    error ErrInvalidPaymentConfiguration();
    error ErrMaximumThreePaymentTokens();
    error ErrPaymentUnavailable();
    error ErrBaseMainnetOnly();
    error ErrInvalidGeographicID();
    error ErrInvalidEditionMetadata();
    error ErrWrongCanonicalMetadataURI();
    error ErrEditionAlreadyRegistered();
    error ErrUnregisteredOrChangedEdition();
    error ErrInvalidClosedBatch();
    error ErrInvalidRegion();
    error ErrMintUnavailable();
    error ErrMintOfferChanged();
    error ErrPriceChanged();
    error ErrKEYMintDisabled();
    error ErrInvalidRecipientOrPayer();
    error ErrDiscountVerifierUnavailable();
    error ErrExpiredOrInvalidQuote();
    error ErrInvalidStakeSnapshot();
    error ErrQuoteNonceChanged();
    error ErrInvalidStakingProof();
    error ErrEditionUnavailable();
    error ErrDiscountPriceChanged();

    uint256 internal constant CHAIN_ID = 8453;
    struct PaymentConfig { bool enabled; uint128 discovery; uint128 expedition; uint128 destination; }
    mapping(address=>PaymentConfig) public payments;
    address[] public paymentTokens;
    mapping(address=>bool) private knownPayment;
    event PaymentConfigured(address indexed token,bool enabled,uint128 discovery,uint128 expedition,uint128 destination,uint256 version);
    // At most three permanent token identities; prices/enable flags may change at any time.
    // Previously paid draws and refunds retain their original token and exact amount.
    function configurePayment(address token,bool enabled,uint128 discovery,uint128 expedition,uint128 destination) external onlyOwner nonReentrant {
        _configurePayment(token,enabled,discovery,expedition,destination);
    }
    function _configurePayment(address token,bool enabled,uint128 discovery,uint128 expedition,uint128 destination) internal {
        if(!(token.code.length!=0 && token!=address(this) && discovery>=100 && expedition>=100 && destination>=100)) revert ErrInvalidPaymentConfiguration();
        if(!knownPayment[token]){
            if(!(paymentTokens.length<3)) revert ErrMaximumThreePaymentTokens();
            knownPayment[token]=true;paymentTokens.push(token);
        }
        payments[token]=PaymentConfig(enabled,discovery,expedition,destination);
        verifierVersion++;
        emit PaymentConfigured(token,enabled,discovery,expedition,destination,verifierVersion);
    }
    function priceForStake(address token,uint8 mode,uint256 stake) public view returns(uint256){
        PaymentConfig memory p=payments[token];
        if(!(p.enabled && mode<3)) revert ErrPaymentUnavailable();
        uint256 amount=mode==0?p.discovery:mode==1?p.expedition:p.destination;
        return amount*(10000-IslandsFees.discountBps(stake))/10000;
    }
    bytes32 public constant RANDOM_QUOTE_TYPEHASH = keccak256("RandomMintQuote(address payer,address recipient,address paymentToken,bytes32 region,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion)");
    struct RandomMintQuote { address payer; address recipient; address paymentToken; bytes32 region; uint256 basePrice; uint256 stakedKeys; uint256 stakeBlock; uint256 issuedAt; uint256 deadline; uint256 nonce; uint256 verifierVersion; }
    struct Draw { uint256 id; uint64 sequence; uint64 expiresAt; address payer; address recipient; address paymentToken; bytes32 region; uint256 price; uint256 word; bool ready; }
    struct Claim { uint256 tokenId; address payer; address recipient; address paymentToken; uint256 price; }
    mapping(uint256=>bytes32) public editionRegion;
    mapping(uint256=>bool) public randomEligible;
    mapping(bytes32=>uint256[]) private pools;
    mapping(bytes32=>mapping(uint256=>uint256)) private poolIndex;
    mapping(uint256=>bool) public reservedEdition;
    mapping(uint256=>Claim) public randomClaims;
    uint256 public constant RANDOM_TIMEOUT = 1 hours;
    uint256 internal constant REQUEST_WINDOW = 60 seconds;
    uint256 internal constant MAX_PENDING_DRAWS = 16;
    mapping(uint256=>Draw) private draws;
    mapping(bytes32=>uint256) private sequenceDraw;
    mapping(address=>uint256) public pendingDrawForPayer;
    mapping(bytes32=>uint256) public pendingInRegion;
    mapping(address=>mapping(address=>uint256)) public randomRefunds;
    uint256 public drawCount;
    uint256 public nextDraw = 1;
    uint256 public pendingDraws;
    uint256 public admissionClosesAt;
    mapping(address=>uint256) public escrowed;
    address public entropy;
    address public entropyProvider;
    uint32 public entropyCallbackGas;
    error IncorrectEntropyFee();
    error RandomDrawNotExpired();
    error RandomRecoveryRequired();
    event RandomEligibilitySet(uint256 indexed tokenId,bool eligible);
    event RandomMintExpired(uint256 indexed drawId,address indexed payer,address indexed paymentToken,uint256 refund);
    event RandomRefundWithdrawn(address indexed payer,address indexed paymentToken,uint256 amount);
    bool public randomMintEnabled;
    error RandomUnavailable();
    error InventoryLocked();
    error InvalidRandomConfig();
    error InvalidRandomQuote();
    error InvalidRandomClaim();
    event RandomMintRequested(uint256 indexed drawId,uint64 indexed sequence,address indexed payer,address paymentToken,bytes32 region,uint256 price);
    event RandomnessReceived(uint256 indexed drawId);
    event RandomMintAllocated(uint256 indexed drawId,uint256 indexed tokenId);
    event RandomMintClaimed(uint256 indexed drawId,uint256 indexed tokenId);
    event EditionRegionSet(uint256 indexed tokenId,bytes32 indexed region);
    event RandomMintEnabled(bool enabled);
    event RandomnessConfigured(address indexed entropyContract,address indexed provider,uint32 callbackGas);
    uint256 public constant MAX_QUOTE_AGE = 600;
    bytes32 public constant QUOTE_TYPEHASH = keccak256("MintQuote(address payer,address recipient,address paymentToken,uint256 tokenId,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion,bytes32 metadataHash)");

    struct Edition { bytes32 metadataHash; bytes32 imageSha256; }
    struct MintQuote {
        address payer;
        address recipient;
        address paymentToken;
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

    constructor() IslandsFlexibleCore(IslandsFees.KEY,IslandsFees.CREATOR,IslandsFees.MINT_PROCEEDS_RECIPIENT,IslandsFees.ROYALTY_RECIPIENT,"ISLANDS","ISLANDS") EIP712("ISLANDS Flexible Mint","2") {
        if(!(block.chainid == CHAIN_ID)) revert ErrBaseMainnetOnly();
        _configurePayment(KEY,true,350000 ether,600000 ether,1000000 ether);
    }

    /// @notice North-Up = 2*islandId-1; South-Up = 2*islandId. No launch supply cap.
    function editionTokenId(uint256 islandId,bool southUp) public pure returns(uint256) {
        if(!(islandId != 0 && islandId <= type(uint256).max / 2)) revert ErrInvalidGeographicID();
        return islandId * 2 - (southUp ? 0 : 1);
    }
    function editionMetadataURI(uint256 islandId,bool southUp) public pure returns(string memory) {
        if(!(islandId != 0)) revert ErrInvalidGeographicID();
        string memory id=Strings.toString(islandId);
        while(bytes(id).length<6) id=string.concat("0",id);
        return string.concat("https://islands-kappa.vercel.app/nft/",id,southUp ? "-S.json" : "-N.json");
    }
    /// @notice Permanently binds a canonical slot; registering does not release or mint it.
    function registerEdition(uint256 islandId,bool southUp,string calldata uri,bytes32 imageSha256) external onlyOwner { _register(islandId,southUp,uri,imageSha256); }
    function _register(uint256 islandId,bool southUp,string memory uri,bytes32 imageSha256) internal {
        uint256 tokenId=editionTokenId(islandId,southUp);
        if(!(bytes(uri).length != 0 && imageSha256 != bytes32(0))) revert ErrInvalidEditionMetadata();
        if(!(keccak256(bytes(uri)) == keccak256(bytes(editionMetadataURI(islandId,southUp))))) revert ErrWrongCanonicalMetadataURI();
        if(!(editions[tokenId].metadataHash == bytes32(0))) revert ErrEditionAlreadyRegistered();
        editions[tokenId]=Edition(keccak256(bytes(uri)),imageSha256);
        emit EditionRegistered(tokenId,islandId,southUp,uri,imageSha256);
    }
    function _validateEdition(uint256 tokenId,string memory uri) internal view override {
        bytes32 registered=editions[tokenId].metadataHash;
        if(!(registered != bytes32(0) && registered == keccak256(bytes(uri)))) revert ErrUnregisteredOrChangedEdition();
    }
    struct IslandBatch { uint256 islandId; bytes32 region; bytes32 northImageSha256; bytes32 southImageSha256; }
    /// @notice Register, assign region, enable shared pools and list both orientations atomically.
    /// @dev Only closed inventory preparation. A failed item reverts the entire batch.
    function registerIslandBatch(IslandBatch[] calldata batch) external onlyOwner nonReentrant {
        if(!(!keyMintEnabled && !randomMintEnabled && pendingDraws==0 && batch.length>0 && batch.length<=16)) revert ErrInvalidClosedBatch();
        for(uint256 i;i<batch.length;i++){
            IslandBatch calldata e=batch[i];
            if(!(e.region!=bytes32(0))) revert ErrInvalidRegion();
            for(uint256 j;j<2;j++){
                bool south=j==1;uint256 tokenId=editionTokenId(e.islandId,south);
                string memory uri=editionMetadataURI(e.islandId,south);
                _register(e.islandId,south,uri,south?e.southImageSha256:e.northImageSha256);
                _setRegion(tokenId,e.region);
                _setEligibility(tokenId,true);
                _list(tokenId,uri);
            }
        }
    }
    /// @notice Zero disables discounts; changing verifier also invalidates all outstanding quotes.
    function setDiscountVerifier(address verifier) external onlyOwner {
        discountVerifier=verifier;
        verifierVersion++;
        emit DiscountVerifierChanged(verifier,verifierVersion);
    }
    function mintWithToken(uint256 tokenId,address paymentToken,uint256 expectedPrice,bytes32 expectedMetadataHash,address recipient) external nonReentrant {
        if(!(keyMintEnabled && recipient!=address(0) && recipient!=address(this) && msg.sender!=MINT_PROCEEDS_RECIPIENT)) revert ErrMintUnavailable();
        MintOffer memory offer=mintOffers[tokenId];
        if(!(offer.listed && _ownerOf(tokenId)==address(0) && expectedMetadataHash==keccak256(bytes(offer.metadataURI)))) revert ErrMintOfferChanged();
        if(!(expectedPrice==priceForStake(paymentToken,2,0))) revert ErrPriceChanged();
        _settleMint(tokenId,recipient,offer.metadataURI,paymentToken,expectedPrice);
    }
    function quoteDigest(MintQuote calldata quote) public view returns(bytes32) {
        // The struct contains only static ABI types, in QUOTE_TYPEHASH field order.
        return _hashTypedDataV4(keccak256(abi.encode(QUOTE_TYPEHASH,quote)));
    }
    function invalidateMyQuotes() external { quoteNonces[msg.sender]++; }

    /// @notice A short-lived, buyer-bound verifier signature is required for a discount.
    /// @dev The signing service must independently verify the payer's staked Creator and Club Keys across all BaseFriend markets.
    /// Holding liquid keys, a UI slider or self-reported counts are not eligibility proofs.
    function mintWithStakingQuote(MintQuote calldata quote,bytes calldata signature,uint256 expectedPrice) external nonReentrant {
        if(!(keyMintEnabled)) revert ErrKEYMintDisabled();
        if(!(quote.payer == msg.sender && quote.recipient != address(0) && msg.sender != MINT_PROCEEDS_RECIPIENT)) revert ErrInvalidRecipientOrPayer();
        if(!(discountVerifier != address(0) && quote.verifierVersion == verifierVersion)) revert ErrDiscountVerifierUnavailable();
        if(!(quote.issuedAt <= block.timestamp && quote.deadline >= block.timestamp && quote.deadline > quote.issuedAt && quote.deadline - quote.issuedAt <= MAX_QUOTE_AGE)) revert ErrExpiredOrInvalidQuote();
        if(!(quote.stakeBlock != 0 && quote.stakeBlock <= block.number && block.number - quote.stakeBlock <= 300)) revert ErrInvalidStakeSnapshot();
        if(!(quote.nonce == quoteNonces[msg.sender])) revert ErrQuoteNonceChanged();
        if(!(SignatureChecker.isValidSignatureNow(discountVerifier,quoteDigest(quote),signature))) revert ErrInvalidStakingProof();
        MintOffer memory offer=mintOffers[quote.tokenId];
        if(!(offer.listed && _ownerOf(quote.tokenId) == address(0))) revert ErrEditionUnavailable();
        if(!(quote.basePrice == priceForStake(quote.paymentToken,2,0) && quote.metadataHash == keccak256(bytes(offer.metadataURI)))) revert ErrMintOfferChanged();
        uint256 price=priceForStake(quote.paymentToken,2,quote.stakedKeys);
        if(!(price == expectedPrice)) revert ErrDiscountPriceChanged();
        quoteNonces[msg.sender]++;
        _settleMint(quote.tokenId,quote.recipient,offer.metadataURI,quote.paymentToken,price);
        emit StakingDiscountApplied(msg.sender,quote.tokenId,quote.stakedKeys,quote.stakeBlock,price);
    }

    // Region zero denotes the global pool (Discovery). Other keys denote Expedition pools.
    function setEditionRegion(uint256 tokenId,bytes32 region) external onlyOwner { _setRegion(tokenId,region); }
    function _setRegion(uint256 tokenId,bytes32 region) internal {
        if(reservedEdition[tokenId]) revert InventoryLocked();
        if(region==bytes32(0) || editionRegion[tokenId]!=bytes32(0) || editions[tokenId].metadataHash==bytes32(0) || mintOffers[tokenId].listed || _ownerOf(tokenId)!=address(0)) revert InvalidRandomConfig();
        editionRegion[tokenId]=region;
        emit EditionRegionSet(tokenId,region);
    }
    // Explicit, pre-release designation: direct-only slots never enter a random pool.
    // Listed slots may change designation only when no random draws are outstanding.
    function setRandomEligibility(uint256 tokenId,bool eligible) external onlyOwner nonReentrant { _setEligibility(tokenId,eligible); }
    function _setEligibility(uint256 tokenId,bool eligible) internal {
        if(pendingDraws!=0 || reservedEdition[tokenId]) revert InventoryLocked();
        if(editions[tokenId].metadataHash==bytes32(0) || _ownerOf(tokenId)!=address(0) || (eligible && editionRegion[tokenId]==bytes32(0))) revert InvalidRandomConfig();
        randomEligible[tokenId]=eligible;
        if(mintOffers[tokenId].listed) {
            if(eligible){_addPool(bytes32(0),tokenId);_addPool(editionRegion[tokenId],tokenId);}
            else _removeEdition(tokenId);
        }
        emit RandomEligibilitySet(tokenId,eligible);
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
        if(reservedEdition[tokenId]) revert InventoryLocked();
        if(!randomEligible[tokenId]) return;
        // Direct-only purchases and new listings can continue during any pending draw.
        // A pending global draw necessarily protects the whole shared inventory.
        if(pendingInRegion[bytes32(0)]!=0 || pendingInRegion[editionRegion[tokenId]]!=0) revert InventoryLocked();
        if(!listed){_removeEdition(tokenId);return;}
        _addPool(bytes32(0),tokenId);
        bytes32 region=editionRegion[tokenId];
        if(region!=bytes32(0)) _addPool(region,tokenId);
    }
    function configureRandomness(address entropyContract,address provider,uint32 callbackGas) external onlyOwner {
        if(pendingDraws!=0 || randomMintEnabled) revert InventoryLocked();
        if(entropyContract.code.length==0 || provider==address(0) || callbackGas<100000) revert InvalidRandomConfig();
        entropy=entropyContract;entropyProvider=provider;entropyCallbackGas=callbackGas;
        emit RandomnessConfigured(entropyContract,provider,callbackGas);
    }
    function entropyFee() public view returns(uint256) {
        if(entropy==address(0)) revert InvalidRandomConfig();
        return IIslandsFlexibleEntropy(entropy).getFeeV2(entropyProvider,entropyCallbackGas);
    }
    function setRandomMintEnabled(bool enabled) external onlyOwner {
        if(enabled && entropy==address(0)) revert InvalidRandomConfig();
        randomMintEnabled=enabled;
        emit RandomMintEnabled(enabled);
    }
    function randomPriceForStake(address paymentToken,bytes32 region,uint256 verifiedStakedKeys) public view returns(uint256) {
        return priceForStake(paymentToken,region==bytes32(0)?0:1,verifiedStakedKeys);
    }
    function randomQuoteDigest(RandomMintQuote calldata q) public view returns(bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(RANDOM_QUOTE_TYPEHASH,q)));
    }
    function requestRandomMint(address paymentToken,bytes32 region,address recipient,uint256 expectedPrice) external payable nonReentrant returns(uint256) {
        if(expectedPrice!=randomPriceForStake(paymentToken,region,0)) revert InvalidRandomQuote();
        return _requestDraw(paymentToken,region,recipient,expectedPrice);
    }
    function requestRandomMintWithQuote(RandomMintQuote calldata q,bytes calldata signature,uint256 expectedPrice) external payable nonReentrant returns(uint256) {
        if(q.payer!=msg.sender || discountVerifier==address(0) || q.verifierVersion!=verifierVersion || q.nonce!=quoteNonces[msg.sender]) revert InvalidRandomQuote();
        if(q.issuedAt>block.timestamp || q.deadline<block.timestamp || q.deadline<=q.issuedAt || q.deadline-q.issuedAt>MAX_QUOTE_AGE || q.stakeBlock==0 || q.stakeBlock>block.number || block.number-q.stakeBlock>300) revert InvalidRandomQuote();
        if(q.basePrice!=randomPriceForStake(q.paymentToken,q.region,0) || expectedPrice!=randomPriceForStake(q.paymentToken,q.region,q.stakedKeys) || !SignatureChecker.isValidSignatureNow(discountVerifier,randomQuoteDigest(q),signature)) revert InvalidRandomQuote();
        quoteNonces[msg.sender]++;
        return _requestDraw(q.paymentToken,q.region,q.recipient,expectedPrice);
    }

    function getDraw(uint256 id) external view returns(Draw memory) {return draws[id];}
    function _sequenceKey(address source,address provider,uint64 sequence) private pure returns(bytes32) {
        return keccak256(abi.encode(source,provider,sequence));
    }
    function _requestDraw(address paymentToken,bytes32 region,address recipient,uint256 price) private returns(uint256 id) {
        // Conservative capacity check: every earlier draw could consume one slot in this pool.
        // FIFO settlement and inventory protection ensure capacity even with overlapping pools.
        if(!keyMintEnabled || !randomMintEnabled || pendingDraws>=MAX_PENDING_DRAWS || pendingDraws>=pools[region].length || pendingDrawForPayer[msg.sender]!=0 || recipient==address(0) || recipient==address(this) || msg.sender==MINT_PROCEEDS_RECIPIENT) revert RandomUnavailable();
        if(pendingDraws==0) admissionClosesAt=block.timestamp+REQUEST_WINDOW;
        else if(block.timestamp>=admissionClosesAt) revert RandomUnavailable();
        uint256 fee=entropyFee();
        if(msg.value!=fee) revert IncorrectEntropyFee();
        id=++drawCount;
        draws[id]=Draw(id,0,uint64(block.timestamp+RANDOM_TIMEOUT),msg.sender,recipient,paymentToken,region,price,0,false);
        pendingDraws++;
        pendingInRegion[region]++;
        pendingDrawForPayer[msg.sender]=id;
        escrowed[paymentToken]+=price;
        _payExact(paymentToken,msg.sender,address(this),price);
        uint64 sequence=IIslandsFlexibleEntropy(entropy).requestV2{value:fee}(entropyProvider,entropyCallbackGas);
        bytes32 sk=_sequenceKey(entropy,entropyProvider,sequence);
        if(sequence==0 || sequenceDraw[sk]!=0) revert InvalidRandomConfig();
        draws[id].sequence=sequence;
        sequenceDraw[sk]=id;
        emit RandomMintRequested(id,sequence,msg.sender,paymentToken,region,price);
    }
    // Pyth may retry the same callback, including after the timeout until expiry is executed.
    function _entropyCallback(uint64 sequence,address provider,bytes32 randomNumber) external {
        if(msg.sender!=entropy) revert InvalidRandomConfig();
        if(provider!=entropyProvider) return;
        uint256 id=sequenceDraw[_sequenceKey(msg.sender,provider,sequence)];
        Draw storage d=draws[id];
        if(id==0 || d.id==0 || d.ready) return;
        d.word=uint256(randomNumber);d.ready=true;
        emit RandomnessReceived(id);
    }
    function _finishDraw(Draw memory d) private {
        delete sequenceDraw[_sequenceKey(entropy,entropyProvider,d.sequence)];
        delete draws[d.id];
        delete pendingDrawForPayer[d.payer];
        pendingInRegion[d.region]--;
        pendingDraws--;
        nextDraw++;
        if(pendingDraws==0) admissionClosesAt=0;
    }
    // Anyone can advance the FIFO head. A recorded result cannot be cancelled even after the deadline.
    function allocateRandomMint(uint256 expectedDrawId) external nonReentrant returns(uint256 tokenId) {
        Draw memory d=draws[nextDraw];
        if(expectedDrawId!=nextDraw || !d.ready) revert RandomUnavailable();
        tokenId=pools[d.region][d.word%pools[d.region].length];
        _removeEdition(tokenId);
        delete mintOffers[tokenId];
        reservedEdition[tokenId]=true;
        randomClaims[d.id]=Claim(tokenId,d.payer,d.recipient,d.paymentToken,d.price);
        _finishDraw(d);
        emit RandomMintAllocated(d.id,tokenId);
    }
    // A public callback failure is recoverable and must never be treated as an unrevealed draw.
    // Queue advancement has no external calls; refund delivery cannot block other buyers.
    function expireRandomMint(uint256 expectedDrawId) external nonReentrant {
        Draw memory d=draws[nextDraw];
        if(expectedDrawId!=nextDraw || d.id==0 || d.ready || block.timestamp<d.expiresAt) revert RandomDrawNotExpired();
        if(entropyRequestStatus(d.id)!=1) revert RandomRecoveryRequired();
        randomRefunds[d.payer][d.paymentToken]+=d.price;
        _finishDraw(d);
        emit RandomMintExpired(d.id,d.payer,d.paymentToken,d.price);
    }
    function entropyRequestStatus(uint256 drawId) public view returns(uint8) {
        Draw memory d=draws[drawId];
        if(d.id==0) revert RandomUnavailable();
        IIslandsFlexibleEntropy.Request memory req=IIslandsFlexibleEntropy(entropy).getRequestV2(entropyProvider,d.sequence);
        if(req.requester!=address(this) || req.provider!=entropyProvider || req.sequenceNumber!=d.sequence) revert RandomRecoveryRequired();
        return req.callbackStatus;
    }
    // Same sequence and original contributions only: Pyth validates the commitments.
    function recoverRandomMint(uint256 drawId,bytes32 userContribution,bytes32 providerContribution) external nonReentrant {
        Draw memory d=draws[drawId];
        if(d.id==0 || d.ready) revert RandomUnavailable();
        IIslandsFlexibleEntropy(entropy).revealWithCallback(entropyProvider,d.sequence,userContribution,providerContribution);
    }
    function withdrawRandomRefund(address paymentToken) external nonReentrant {
        uint256 price=randomRefunds[msg.sender][paymentToken];
        if(price==0) revert InvalidRandomClaim();
        delete randomRefunds[msg.sender][paymentToken];
        escrowed[paymentToken]-=price;
        _payExact(paymentToken,address(this),msg.sender,price);
        emit RandomRefundWithdrawn(msg.sender,paymentToken,price);
    }
    // Anyone can deliver to the bound recipient. Only the payer can redirect an incompatible recipient.
    // Neither a ready draw nor an allocated edition can be cancelled or rerolled.
    function claimRandomMint(uint256 drawId,address recipientOverride) external nonReentrant {
        Claim memory c=randomClaims[drawId];
        if(c.tokenId==0 || recipientOverride==address(this) || (recipientOverride!=address(0) && msg.sender!=c.payer)) revert InvalidRandomClaim();
        address recipient=recipientOverride==address(0)?c.recipient:recipientOverride;
        delete randomClaims[drawId];
        escrowed[c.paymentToken]-=c.price;
        _settleProceeds(address(this),c.tokenId,c.paymentToken,c.price);
        _deliverMint(c.tokenId,c.payer,recipient,editionMetadataURI((c.tokenId+1)/2,c.tokenId%2==0),c.paymentToken,c.price);
        reservedEdition[c.tokenId]=false;
        emit RandomMintClaimed(drawId,c.tokenId);
    }
}
