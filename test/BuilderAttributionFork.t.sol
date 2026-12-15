// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {USDCProductionForkTest} from "./USDCProductionFork.t.sol";
contract BuilderAttributionForkTest is USDCProductionForkTest {
 bytes constant SUFFIX=hex"62635f66793038376c79330b0080218021802180218021802180218021";
 function testAttributedDestination() public {
  enableUSDC();disableKEY();
  uint256 id=nft.poolTokenAt(bytes32(0),0);
  (bool listed,string memory uri)=nft.mintOffers(id);assertTrue(listed);
  uint256 a=usdc.balanceOf(OWNER);uint256 b=usdc.balanceOf(POOL);
  vm.startPrank(BUYER);usdc.approve(COLLECTION,DESTINATION);
  (bool ok,bytes memory result)=COLLECTION.call(bytes.concat(abi.encodeCall(nft.mintWithToken,(id,USDC,DESTINATION,keccak256(bytes(uri)),BUYER)),SUFFIX));
  assertTrue(ok,string(result));vm.stopPrank();
  assertEq(nft.ownerOf(id),BUYER);assertEq(usdc.balanceOf(OWNER)-a,161500);assertEq(usdc.balanceOf(POOL)-b,28500);
 }
 function testAttributedRandomModes() public {
  enableUSDC();disableKEY();
  uint256 initial=usdc.balanceOf(BUYER);
  bytes32[2] memory regions=[bytes32(0),REGION];
  uint256[2] memory prices=[uint256(DISCOVERY),uint256(EXPEDITION)];
  for(uint256 i;i<2;i++){
   vm.startPrank(BUYER);usdc.approve(COLLECTION,prices[i]);
   (bool ok,bytes memory result)=COLLECTION.call{value:nft.entropyFee()}(bytes.concat(abi.encodeCall(nft.requestRandomMint,(USDC,regions[i],BUYER,prices[i])),SUFFIX));
   assertTrue(ok,string(result));vm.stopPrank();
   uint256 id=abi.decode(result,(uint256));assertEq(nft.getDraw(id).price,prices[i]);
   vm.warp(uint256(nft.getDraw(id).expiresAt)+1);nft.expireRandomMint(id);
   vm.prank(BUYER);nft.withdrawRandomRefund(USDC);
  }
  assertEq(usdc.balanceOf(BUYER),initial);
 }
}
