// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

import "../lib/src/abstract-base/AbstractCallback.sol";

interface IPriceFeed {
    function price() external view returns (uint256);
}

/// @title GuardedVault — a position vault on Base Sepolia with reactive stop-loss protection.
/// @notice Users deposit ETH into a "position" with a stop price. A Reactive
///         Smart Contract (AutoGuardReactive, on Reactive Lasna) watches the
///         price feed; when the price falls to the stop, it calls back into
///         executeProtection() through the Reactive callback proxy and the
///         position is closed and refunded automatically — set it and forget it.
/// @dev Callback safety: executeProtection() is restricted to the callback
///      proxy (authorizedSenderOnly) and to our reactive contract's RVM
///      (rvmIdOnly), and it re-checks the live price against the stop before
///      paying out, so a spurious callback cannot drain a position early.
contract GuardedVault is AbstractCallback {
    IPriceFeed public feed;
    uint256 public nextPositionId = 1;

    struct Position {
        address owner;
        uint256 amount;
        uint256 entryPrice;
        uint256 stopPrice;
        bool active;
    }

    mapping(uint256 => Position) public positions;

    event PositionOpened(
        uint256 indexed positionId,
        address indexed owner,
        uint256 amount,
        uint256 entryPrice,
        uint256 stopPrice
    );
    event ProtectionExecuted(
        uint256 indexed positionId,
        address indexed owner,
        uint256 amount,
        uint256 exitPrice
    );
    event PositionClosed(uint256 indexed positionId, address indexed owner, uint256 amount);

    constructor(address callbackProxy_, address feed_) AbstractCallback(callbackProxy_) payable {
        feed = IPriceFeed(feed_);
    }

    /// @notice Open a protected position. The deposit is held until the owner
    ///         closes it or the reactive stop-loss executes.
    function openPosition(uint256 stopPrice) external payable returns (uint256 positionId) {
        require(msg.value > 0, "no value");
        uint256 entry = feed.price();
        require(stopPrice > 0 && stopPrice < entry, "stop must be below entry");
        positionId = nextPositionId++;
        positions[positionId] = Position(msg.sender, msg.value, entry, stopPrice, true);
        emit PositionOpened(positionId, msg.sender, msg.value, entry, stopPrice);
    }

    /// @notice Manual close by the position owner, any time.
    function closePosition(uint256 positionId) external {
        Position storage p = positions[positionId];
        require(p.active, "not active");
        require(p.owner == msg.sender, "not owner");
        p.active = false;
        (bool ok, ) = payable(p.owner).call{value: p.amount}("");
        require(ok, "payout failed");
        emit PositionClosed(positionId, p.owner, p.amount);
    }

    /// @notice Reactive callback entry point. The callback proxy overwrites the
    ///         first argument with the RVM ID of the requesting reactive contract.
    function executeProtection(address rvm_id, uint256 positionId)
        external
        authorizedSenderOnly
        rvmIdOnly(rvm_id)
    {
        Position storage p = positions[positionId];
        require(p.active, "not active");
        uint256 current = feed.price();
        require(current <= p.stopPrice, "stop not breached");
        p.active = false;
        (bool ok, ) = payable(p.owner).call{value: p.amount}("");
        require(ok, "payout failed");
        emit ProtectionExecuted(positionId, p.owner, p.amount, current);
    }
}
