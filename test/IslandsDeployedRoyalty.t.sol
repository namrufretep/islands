// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
interface IDeployedRoyalty {
 function royaltyInfo(uint256 tokenId,uint256 salePrice) external view returns(address,uint256);
 function supportsInterface(bytes4 id) external view returns(bool);
 function ROYALTY_RECIPIENT() external view returns(address);
}
/// Exact deployed runtime, local read-only fork; no impersonation or state mutation.
/// Independent oracle: construct sale from quotient and remainder rather than dividing the input.
contract IslandsDeployedRoyaltyTest is Test {
 address constant COLLECTION=address(bytes20(hex"a974c0e96393c6daf054fe0d7a9f16112eac0c8f"));
 address constant RECIPIENT=address(bytes20(hex"69d77152842eff2642af99cde5b8513e7c77b1b3"));
 uint256 constant AT=66037533;
 IDeployedRoyalty constant nft=IDeployedRoyalty(COLLECTION);
 function setUp() public {
  string memory url=vm.envOr("ISLANDS_BASE_FORK_URL",string(""));
  if(bytes(url).length==0){vm.skip(true);return;}
  vm.createSelectFork(url,AT);
  assertEq(block.chainid,8453);
  assertEq(COLLECTION.codehash,hex"fd899dc024f83edb8a568f9ae85fa9202bf7a5fa8789837d4a7892c715265b45");
 }
 function check(uint256 id,uint256 sale,uint256 expected) internal view {
  (address recipient,uint256 amount)=nft.royaltyInfo(id,sale);
  assertEq(recipient,RECIPIENT);assertEq(amount,expected);
 }
 function testERC2981InterfaceAndRecipient() public view {
  assertTrue(nft.supportsInterface(0x2a55205a));
  assertEq(nft.ROYALTY_RECIPIENT(),RECIPIENT);
 }
 function testBoundaryPricesAndTokenIds() public view {
  check(0,0,0);check(1,1,0);check(1008,9,0);check(1009,10,1);
  check(type(uint256).max,11,1);check(1,99,9);check(1,100,10);
  check(1,101,10);check(1,1 ether,0.1 ether);
  uint256 max=type(uint256).max;
  uint256 q=11579208923731619542357098500868790785326998466564056403945758400791312963993;
  for(uint256 r=0;r<=5;r++)check(type(uint256).max,max-5+r,q);
  check(1,max-6,q-1);
 }
 function testFuzzConstructedQuotientAndRemainder(uint256 seed,uint8 residue,uint256 tokenId) public view {
  uint256 q=seed%((type(uint256).max/10)+1);
  uint256 r=uint256(residue)%10;
  if(q==type(uint256).max/10) r=r%6;
  uint256 sale=q*10+r;
  check(tokenId,sale,q);
 }
}
