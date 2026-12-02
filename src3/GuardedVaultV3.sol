// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IPayable } from "../lib-omni/src/interfaces/IPayable.sol";
import { AbstractCallback } from "../lib-omni/src/base/AbstractCallback.sol";

interface IPriceFeed {
    /// @dev MockPriceFeed exposes `price()` (NOT getPrice — v2's wrong method name
    ///      caused the first callback to revert; fixed here and pre-flight simulated).
    function price() external view returns (uint256);
}

/// @title GuardedVaultV3 — demo vault on Base Sepolia guarded by an AutoGuard reactive
///        contract on Reactive Lasna (Omni stack). Only the Reactive callback can
///        auto-close a position: proxy-only + authorized-sender-only, and the live
///        price is re-checked on-chain before any refund.
contract GuardedVaultV3 is AbstractCallback {
    IPriceFeed public immutable feed;

    struct Position {
        address owner;
        uint256 amount;
        uint256 entryPrice;
        uint256 stopPrice;
        bool active;
    }

    mapping(uint256 => Position) public positions;
    uint256 public nextPositionId;

    event PositionOpened(address indexed owner, uint256 indexed positionId, uint256 entryPrice, uint256 stopPrice);
    event ProtectionExecuted(uint256 indexed positionId, address indexed owner, uint256 amount, uint256 priceAtExecution);
    event Withdrawn(address indexed owner, uint256 amount);

    constructor(address callbackProxy_, address reactive_, address feed_)
        payable
        AbstractCallback(IPayable(payable(callbackProxy_)), reactive_)
    {
        feed = IPriceFeed(feed_);
    }

    /// @notice Open a demo position: lock ETH, record entry + stop prices.
    function openPosition(uint256 entryPrice_, uint256 stopPrice_) external payable returns (uint256 positionId) {
        require(msg.value > 0, "no value");
        require(stopPrice_ > 0 && stopPrice_ < entryPrice_, "bad stop");
        positionId = ++nextPositionId;
        positions[positionId] = Position({
            owner: msg.sender,
            amount: msg.value,
            entryPrice: entryPrice_,
            stopPrice: stopPrice_,
            active: true
        });
        emit PositionOpened(msg.sender, positionId, entryPrice_, stopPrice_);
    }

    /// @notice Reactive callback entry point. First argument is overwritten by the network
    ///         with the requesting reactive contract's address and verified by onlyCallbackSender;
    ///         onlyServiceProvider restricts the caller to the Base Sepolia callback proxy.
    ///         The live price is re-checked here, so a stale or forged trigger cannot drain funds.
    function executeProtection(address sender_, uint256 positionId_)
        external
        onlyServiceProvider
        onlyCallbackSender(sender_)
    {
        Position storage p = positions[positionId_];
        require(p.active, "not active");
        uint256 price = feed.price();
        require(price <= p.stopPrice, "price above stop");
        p.active = false;
        uint256 amount = p.amount;
        p.amount = 0;
        (bool ok, ) = payable(p.owner).call{value: amount}("");
        require(ok, "refund failed");
        emit ProtectionExecuted(positionId_, p.owner, amount, price);
    }

    /// @notice Manual exit for the position owner (any time, at the position's locked amount).
    function withdraw(uint256 positionId_) external {
        Position storage p = positions[positionId_];
        require(p.active, "not active");
        require(p.owner == msg.sender, "not owner");
        p.active = false;
        uint256 amount = p.amount;
        p.amount = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "withdraw failed");
        emit Withdrawn(msg.sender, amount);
    }

    /// @notice Settles outstanding debt to the callback proxy from this contract's own balance.
    function coverDebt() external {
        _coverDebt();
    }
}
