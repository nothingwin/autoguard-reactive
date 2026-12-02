// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

/// @title MockPriceFeed — owner-settable price feed on Base Sepolia.
/// @notice Stands in for a real oracle (Chainlink etc.) so the AutoGuard loop
///         can be demonstrated end-to-end on testnet. Emits PriceUpdated on
///         every change; the AutoGuard reactive contract subscribes to it.
contract MockPriceFeed {
    address public owner;
    uint256 public price;

    event PriceUpdated(uint256 newPrice);

    constructor(uint256 initialPrice) {
        owner = msg.sender;
        price = initialPrice;
        emit PriceUpdated(initialPrice);
    }

    function setPrice(uint256 newPrice) external {
        require(msg.sender == owner, "owner only");
        price = newPrice;
        emit PriceUpdated(newPrice);
    }
}
