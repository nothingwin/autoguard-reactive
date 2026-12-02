// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

import "../lib/src/interfaces/IReactive.sol";
import "../lib/src/abstract-base/AbstractReactive.sol";

/// @title AutoGuardReactive — the Reactive Smart Contract behind AutoGuard.
/// @notice Deployed on Reactive Lasna. It subscribes to two event streams on
///         Base Sepolia (chain 84532):
///           1. GuardedVault.PositionOpened — learns each position's stop price.
///           2. MockPriceFeed.PriceUpdated  — watches the market.
///         When the price falls to a tracked position's stop, it emits a
///         Callback that makes GuardedVault.executeProtection() close and
///         refund the position — no keeper, no bot, no user action.
contract AutoGuardReactive is IReactive, AbstractReactive {
    uint256 private constant BASE_SEPOLIA = 84532;
    uint64 private constant GAS_LIMIT = 1000000;

    address public feed;
    address public vault;
    uint256 public priceTopic;
    uint256 public openedTopic;

    // ReactVM-side position registry, built from PositionOpened logs.
    mapping(uint256 => uint256) public stopOf;
    mapping(uint256 => bool) public isActive;
    uint256[] public tracked;

    event PositionTracked(uint256 indexed positionId, uint256 stopPrice);
    event ProtectionTriggered(uint256 indexed positionId, uint256 price, uint256 stopPrice);

    constructor(
        address feed_,
        address vault_,
        uint256 priceTopic_,
        uint256 openedTopic_
    ) payable {
        feed = feed_;
        vault = vault_;
        priceTopic = priceTopic_;
        openedTopic = openedTopic_;

        if (!vm) {
            service.subscribe(
                BASE_SEPOLIA,
                feed_,
                priceTopic_,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE
            );
            service.subscribe(
                BASE_SEPOLIA,
                vault_,
                openedTopic_,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE
            );
        }
    }

    /// @inheritdoc IReactive
    function react(LogRecord calldata log) external vmOnly {
        if (log.topic_0 == openedTopic) {
            uint256 positionId = log.topic_1;
            (, , uint256 stopPrice) = abi.decode(log.data, (uint256, uint256, uint256));
            if (!isActive[positionId]) {
                tracked.push(positionId);
            }
            stopOf[positionId] = stopPrice;
            isActive[positionId] = true;
            emit PositionTracked(positionId, stopPrice);
        } else if (log.topic_0 == priceTopic) {
            uint256 price = abi.decode(log.data, (uint256));
            for (uint256 i = 0; i < tracked.length; i++) {
                uint256 id = tracked[i];
                if (isActive[id] && price <= stopOf[id]) {
                    isActive[id] = false;
                    emit ProtectionTriggered(id, price, stopOf[id]);
                    bytes memory payload = abi.encodeWithSignature(
                        "executeProtection(address,uint256)",
                        address(0),
                        id
                    );
                    emit Callback(BASE_SEPOLIA, vault, GAS_LIMIT, payload);
                }
            }
        }
    }
}
