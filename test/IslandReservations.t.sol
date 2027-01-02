// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IslandReservations} from "../contracts/IslandReservations.sol";
import {IslandsFlexibleLaunch} from "../contracts/IslandsFlexibleLaunch.sol";
import {IslandsFlexibleLaunchBase} from "../contracts/IslandsFlexibleLaunchBase.sol";
import {IslandsFees} from "../contracts/IslandsFees.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface ReservationVm {
    function chainId(uint256) external;
    function cloneAccount(address, address) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert() external;
}

contract ReservationCash is ERC20 {
    constructor() ERC20("Test", "T") {}

    function mint(address who) external {
        _mint(who, 1000000);
    }
}

contract ReservationTest {
    ReservationVm constant vm = ReservationVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant owner = IslandsFees.CREATOR;
    address constant a = address(1001);
    address constant b = address(1002);
    ReservationCash constant cash = ReservationCash(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    IslandsFlexibleLaunch constant nft =
        IslandsFlexibleLaunch(address(bytes20(hex"a974c0e96393c6daf054fe0d7a9f16112eac0c8f")));
    IslandReservations sale;

    function setUp() public {
        vm.chainId(8453);
        vm.warp(10000);
        bytes memory token = address(new ReservationCash()).code;
        vm.etch(address(cash), token);
        vm.etch(IslandsFees.KEY, token);
        vm.cloneAccount(address(new IslandsFlexibleLaunch()), address(nft));
        sale = new IslandReservations();
        vm.prank(owner);
        sale.open(123, 530);
        cash.mint(a);
        cash.mint(b);
        vm.prank(a);
        cash.approve(address(sale), 1000000);
        vm.prank(b);
        cash.approve(address(sale), 1000000);
    }

    function register() internal {
        IslandsFlexibleLaunchBase.IslandBatch[] memory batch = new IslandsFlexibleLaunchBase.IslandBatch[](1);
        batch[0] =
            IslandsFlexibleLaunchBase.IslandBatch(530, bytes32(uint256(1)), bytes32(uint256(2)), bytes32(uint256(3)));
        vm.prank(owner);
        nft.registerIslandBatch(batch);
    }

    function publish(bool south) internal {
        string memory uri = nft.editionMetadataURI(530, south);
        vm.prank(owner);
        nft.issue(address(sale), south ? 1060 : 1059, uri);
    }

    function testSeparatedClocksAndSettlement() public {
        vm.prank(a);
        sale.bid(1059, 210000, 0, 0);
        vm.prank(a);
        sale.bid(1060, 210000, 0, 0);
        register();
        publish(false);
        publish(true);
        require(nft.availableInPool(0) == 0);
        vm.warp(13599);
        vm.prank(b);
        sale.bid(1059, 260000, 210000, 13600);
        require(sale.credit(a) == 210000);
        vm.prank(a);
        sale.withdraw();
        require(cash.balanceOf(a) == 790000);
        vm.warp(13600);
        sale.settle(1060, a);
        vm.expectRevert();
        sale.settle(1059, b);
        vm.warp(17198);
        vm.prank(a);
        sale.bid(1059, 310000, 260000, 17199);
        vm.warp(20798);
        vm.expectRevert();
        vm.prank(b);
        sale.bid(1059, 360000, 310000, 20798);
        vm.expectRevert();
        sale.settle(1059, b);
        sale.settle(1059, a);
        require(nft.ownerOf(1059) == a && nft.ownerOf(1060) == a);
        require(sale.credit(owner) == 520000 && sale.credit(b) == 260000);
        vm.prank(owner);
        sale.withdraw();
        vm.prank(b);
        sale.withdraw();
        require(cash.balanceOf(address(sale)) == 0);
    }

    function testPublicSiblingAndPreReleaseBid() public {
        vm.prank(a);
        sale.bid(1059, 210000, 0, 0);
        vm.warp(20000);
        vm.prank(b);
        sale.bid(1059, 270000, 210000, 0);
        register();
        publish(false);
        require(nft.availableInPool(0) == 1);
        (bool listed,) = nft.mintOffers(1060);
        require(listed);
        vm.expectRevert();
        vm.prank(a);
        sale.bid(1060, 210000, 0, 0);
        vm.expectRevert();
        vm.prank(a);
        sale.bid(1059, 320000, 270000, 0);
    }

    function testBoundsAndExpiry() public {
        vm.expectRevert();
        vm.prank(b);
        sale.open(456, 531);
        vm.expectRevert();
        vm.prank(owner);
        sale.open(123, 531);
        vm.expectRevert();
        vm.prank(a);
        sale.bid(1059, 200000, 0, 0);
        vm.prank(a);
        sale.bid(1059, 210000, 0, 0);
        vm.expectRevert();
        vm.prank(b);
        sale.bid(1059, 250000, 210000, 0);
        vm.expectRevert();
        vm.prank(a);
        sale.bid(1059, 260000, 210000, 0);
        vm.expectRevert();
        sale.expire(1059);
        vm.warp(10000 + 30 days);
        sale.expire(1059);
        vm.prank(a);
        sale.withdraw();
        require(cash.balanceOf(a) == 1000000);
        vm.expectRevert();
        vm.prank(a);
        sale.withdraw();
    }

    function testMixedInventory() public {
        vm.prank(a);
        sale.bid(1059, 210000, 0, 0);
        string memory n = nft.editionMetadataURI(530, false);
        string memory s = nft.editionMetadataURI(530, true);
        vm.prank(owner);
        nft.registerEdition(530, false, n, bytes32(uint256(1)));
        vm.prank(owner);
        nft.registerEdition(530, true, s, bytes32(uint256(2)));
        vm.expectRevert();
        vm.prank(b);
        sale.bid(1060, 210000, 0, 0);
        bytes32 region = keccak256("Europe");
        vm.prank(owner);
        nft.setEditionRegion(1060, region);
        vm.prank(owner);
        nft.setRandomEligibility(1060, true);
        vm.prank(owner);
        nft.setMintOffer(1060, s);
        publish(false);
        require(nft.ownerOf(1059) == address(sale));
        require(nft.availableInPool(0) == 1 && nft.availableInPool(region) == 1);
        require(!nft.randomEligible(1059));
        vm.warp(13599);
        vm.prank(b);
        sale.bid(1059, 260000, 210000, 13600);
        vm.warp(17199);
        sale.settle(1059, b);
        require(nft.ownerOf(1059) == b);
    }

    function testFuzzOutbidAccounting(uint16 whenBid, uint8 extra) public {
        vm.prank(a);
        sale.bid(1059, 210000, 0, 0);
        register();
        publish(false);
        uint256 t = 10000 + uint256(whenBid) % 3600;
        vm.warp(t);
        uint256 amount = 260000 + uint256(extra % 75) * 10000;
        vm.prank(b);
        sale.bid(1059, amount, 210000, 13600);
        (,, uint64 end,, address bidder, uint256 price) = sale.lots(1059);
        require(end == t + 3600 && bidder == b && price == amount);
        require(sale.credit(a) == 210000 && cash.balanceOf(address(sale)) == amount + 210000);
        vm.warp(end);
        sale.settle(1059, b);
        require(sale.credit(owner) == amount && nft.ownerOf(1059) == b);
        vm.prank(a);
        sale.withdraw();
        vm.prank(owner);
        sale.withdraw();
        require(cash.balanceOf(a) == 1000000 && cash.balanceOf(owner) == amount);
        require(cash.balanceOf(address(sale)) == 0);
    }

    function testRejectedDeliveryPreservesFundsAndAllowsRetry() public {
        vm.prank(a);
        sale.bid(1059, 210000, 0, 0);
        register();
        publish(false);
        vm.warp(13600);
        vm.expectRevert();
        vm.prank(a);
        sale.settle(1059, address(this));
        require(sale.credit(owner) == 0 && nft.ownerOf(1059) == address(sale));
        sale.settle(1059, a);
        require(sale.credit(owner) == 210000 && nft.ownerOf(1059) == a);
        vm.expectRevert();
        sale.settle(1059, a);
    }

    function testPaidMintBlocksPublicationAndDeadlineReturnsFunds() public {
        vm.prank(a);
        sale.bid(1059, 210000, 0, 0);
        register();
        vm.prank(owner);
        nft.setKeyMintEnabled(true);
        string memory uri = nft.editionMetadataURI(530, false);
        vm.expectRevert();
        vm.prank(owner);
        nft.issue(address(sale), 1059, uri);
        vm.prank(owner);
        nft.setKeyMintEnabled(false);
        vm.warp(10000 + 30 days);
        vm.expectRevert();
        vm.prank(owner);
        nft.issue(address(sale), 1059, uri);
        sale.expire(1059);
        require(sale.credit(a) == 210000 && sale.credit(owner) == 0);
        vm.expectRevert();
        sale.expire(1059);
    }
}
